import {
  getMultiSendCallOnlyDeployment,
  getProxyFactoryDeployment,
  getSafeL2SingletonDeployment,
} from "@safe-global/safe-deployments";
import {
  getSafe4337ModuleDeployment,
  getSafeModuleSetupDeployment,
} from "@safe-global/safe-modules-deployments";
import { ethers } from "ethers";
import { Bundler, Paymaster } from "./apis.mjs";
import { config } from "dotenv";
config();

const {
  SEPOLIA_RPC,
  ENTRYPOINT,
  SEPOLIA_USDC,
  BASE_SEPOLIA_USDC,
  PIMLICO_API_KEY,
  PRIVATE_KEY,
  // NOTE: The paymaster needs to have ERC-4337 deposit, as well as enough
  // tokens to release funds.
  PAYMASTER_ADDRESS,
  DEBITOR_ADDRESS,
  DEPOSITOR_ADDRESS,
} = process.env;

const BUNDLER_URL =
  `https://api.pimlico.io/v2/11155111/rpc?apikey=${PIMLICO_API_KEY}`;
const PAYMASTER_URL = "http://localhost:4000/rpc";

async function main() {
  const provider = new ethers.JsonRpcProvider(SEPOLIA_RPC);
  const bundler = new Bundler(BUNDLER_URL);
  const paymaster = new Paymaster(PAYMASTER_URL);
  const { chainId } = await provider.getNetwork();
  console.log(`using chain ${chainId}`);

  const contracts = {
    EntryPoint: new ethers.Contract(
      ENTRYPOINT,
      [
        "function getNonce(address sender, uint192 key) view returns (uint256 nonce)",
      ],
      provider,
    ),
    ERC20: new ethers.Contract(
      SEPOLIA_USDC,
      [
        "function decimals() view returns (uint8)",
        "function transfer(address to, uint256 value) returns (bool)",
      ],
      provider,
    ),
  };
  for (
    const getDeployment of [
      getSafeL2SingletonDeployment,
      getProxyFactoryDeployment,
      getMultiSendCallOnlyDeployment,
      getSafe4337ModuleDeployment,
      getSafeModuleSetupDeployment,
    ]
  ) {
    const { abi, contractName, networkAddresses } = getDeployment();
    const address = networkAddresses[chainId];
    if (address === undefined) {
      throw new Error(`missing ${chainId} deployment of ${contractName}`);
    }

    contracts[contractName] = new ethers.Contract(address, abi, provider);
  }

  const owner = new ethers.Wallet(PRIVATE_KEY, provider);
  console.log(`using owner ${owner.address}`);

  const proxyCreationCode = await contracts.SafeProxyFactory
    .proxyCreationCode();
  const setupData = contracts.SafeL2.interface.encodeFunctionData("setup", [
    [owner.address],
    1,
    contracts.SafeModuleSetup.target,
    contracts.SafeModuleSetup.interface.encodeFunctionData("enableModules", [
      [contracts.Safe4337Module.target],
    ]),
    contracts.Safe4337Module.target,
    ethers.ZeroAddress,
    0,
    ethers.ZeroAddress,
  ]);
  const safe = contracts.Safe4337Module.attach(ethers.getCreate2Address(
    contracts.SafeProxyFactory.target,
    ethers.solidityPackedKeccak256(
      ["bytes32", "uint256"],
      [ethers.keccak256(setupData), 0x5afe],
    ),
    ethers.solidityPackedKeccak256(
      ["bytes", "uint256"],
      [
        proxyCreationCode,
        contracts.SafeL2.target,
      ],
    ),
  ));
  console.log(`using Safe account ${safe.target}`);

  const tokenAmount = ethers.parseUnits(
    "0.1",
    await contracts.ERC20.decimals(),
  );
  const { maxFeePerGas, maxPriorityFeePerGas } = await provider.getFeeData();
  const { userOp, releaseFunds } = await paymaster.getUserOpPaymasterAndData(
    {
      sender: safe.target,
      ...(ethers.dataLength(await provider.getCode(safe.target)) === 0
        ? {
          factory: contracts.SafeProxyFactory.target,
          factoryData: contracts.SafeProxyFactory.interface.encodeFunctionData(
            "createProxyWithNonce",
            [
              contracts.SafeL2.target,
              setupData,
              0x5afe,
            ],
          ),
        }
        : {}),
      nonce: ethers.toBeHex(await contracts.EntryPoint.getNonce(safe, 0)),
      callData: safe.interface.encodeFunctionData(
        "executeUserOp",
        [ethers.ZeroAddress, 0, "0x", 0],
      ),
      callGasLimit: ethers.toBeHex(1000000),
      verificationGasLimit: ethers.toBeHex(500000),
      preVerificationGas: ethers.toBeHex(100000),
      maxFeePerGas: ethers.toBeHex(maxFeePerGas),
      maxPriorityFeePerGas: ethers.toBeHex(maxPriorityFeePerGas * 150n / 100n),
      paymaster: PAYMASTER_ADDRESS,
      signature: ethers.solidityPacked(
        ["uint48", "uint48"],
        [0, 0],
      ),
    },
    {
      token: contracts.ERC20.target,
      amount: ethers.toBeHex(tokenAmount),
      fund: {
        // NOTE: ChainLink chain selectors are not what you expect them to be...
        // This is the chain selector for Base Sepolia:
        chainSelector: ethers.toBeHex(10344971235874465080n),
        debitor: DEBITOR_ADDRESS,
        depositor: DEPOSITOR_ADDRESS,
        token: BASE_SEPOLIA_USDC,
      },
      chainId: ethers.toBeHex(chainId),
    },
  );
  userOp.callData = safe.interface.encodeFunctionData(
    "executeUserOp",
    [
      contracts.MultiSendCallOnly.target,
      0,
      contracts.MultiSendCallOnly.interface.encodeFunctionData("multiSend", [
        ethers.concat(
          [
            releaseFunds,
            {
              to: contracts.ERC20.target,
              value: 0,
              data: contracts.ERC20.interface.encodeFunctionData("transfer", [
                "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE",
                tokenAmount,
              ]),
            },
          ].map(({ to, value, data }) =>
            ethers.solidityPacked(
              ["uint8", "address", "uint256", "uint256", "bytes"],
              [0, to, value, ethers.dataLength(data), data],
            )
          ),
        ),
      ]),
      1,
    ],
  );

  const safeOpHash = await contracts.Safe4337Module.getOperationHash({
    sender: userOp.sender,
    initCode: userOp.factory !== undefined
      ? ethers.solidityPacked(
        ["address", "bytes"],
        [userOp.factory, userOp.factoryData],
      )
      : "0x",
    nonce: userOp.nonce,
    callData: userOp.callData,
    accountGasLimits: ethers.solidityPacked(
      ["uint128", "uint128"],
      [userOp.verificationGasLimit, userOp.callGasLimit],
    ),
    preVerificationGas: userOp.preVerificationGas,
    gasFees: ethers.solidityPacked(
      ["uint128", "uint128"],
      [userOp.maxPriorityFeePerGas, userOp.maxFeePerGas],
    ),
    paymasterAndData: ethers.solidityPacked(
      ["address", "uint128", "uint128", "bytes"],
      [
        userOp.paymaster,
        userOp.paymasterVerificationGasLimit,
        userOp.paymasterPostOpGasLimit,
        userOp.paymasterData,
      ],
    ),
    signature: userOp.signature,
  });

  const userOpHash = await bundler.sendUserOperation(
    {
      ...userOp,
      signature: ethers.concat([
        userOp.signature,
        owner.signingKey.sign(safeOpHash).serialized,
      ]),
    },
    contracts.EntryPoint.target,
  );
  console.log(userOpHash);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = -1;
});
