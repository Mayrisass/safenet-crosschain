import * as protocolKit from "@safe-global/protocol-kit";
import dotenv from "dotenv";
import { ethers } from "ethers";
import * as permissionless from "permissionless";
import * as permissionlessAccounts from "permissionless/accounts";
import * as pimlico from "permissionless/clients/pimlico";
import * as viem from "viem";
import * as viemAccounts from "viem/accounts";
import * as viemChains from "viem/chains";

import {
  EntryPointInterface,
  ERC20Interface,
  PaymasterFactory,
  OnchainGuardFactory,
  GuardSetupFactory,
  SafeGuardSetupInterface,
} from "../src/contracts";
import { MetaTransaction, SpendRequest } from "../src/datatypes";
import { create2Deploy } from "../src/deployment";
import { Paymaster } from "../src/paymaster";

dotenv.config({ path: `${__dirname}/../../.env` });
const {
  PRIVATE_KEY,
  SEPOLIA_RPC,
  BASE_SEPOLIA_RPC,
  PIMLICO_API_KEY,
  PAYMASTER_OWNER,
  ENTRYPOINT,
  SEPOLIA_USDC,
  BASE_SEPOLIA_USDC,
  SEPOLIA_CCIP_ROUTER,
  BASE_SEPOLIA_CCIP_ROUTER,
} = process.env;

if (ENTRYPOINT !== permissionless.ENTRYPOINT_ADDRESS_V07) {
  throw new Error(`unsupported entry point ${ENTRYPOINT}`);
}

const deployer = new ethers.Wallet(PRIVATE_KEY!);
const paymasterClient = new Paymaster("http://localhost:4000/rpc");

const sepolia = {
  chain: viemChains.sepolia,
  provider: new ethers.JsonRpcProvider(SEPOLIA_RPC!),
  pimlicoUrl: `https://api.pimlico.io/v2/sepolia/rpc?apikey=${PIMLICO_API_KEY}`,
  chainSelector: 16015286601757825753n,
};
const baseSepolia = {
  chain: viemChains.baseSepolia,
  provider: new ethers.JsonRpcProvider(BASE_SEPOLIA_RPC!),
  pimlicoUrl: `https://api.pimlico.io/v2/84532/rpc?apikey=${PIMLICO_API_KEY}`,
  chainSelector: 10344971235874465080n,
};

async function deploy(
  { provider }: { provider: ethers.Provider },
  name: string,
  factory: ethers.ContractFactory,
  args?: unknown[],
  salt?: bigint
): Promise<ethers.Contract> {
  console.log(`deploying ${name}...`);
  const contract = await create2Deploy(
    deployer.connect(provider),
    factory,
    args,
    salt
  );
  return contract;
}

function deployed(
  { provider }: { provider: ethers.Provider },
  name: string,
  iface: ethers.Interface,
  address: string
): ethers.Contract {
  console.log(`using ${name} deployed at ${address}`);
  return new ethers.Contract(address, iface, deployer.connect(provider));
}

async function safeAccount(
  { provider }: { provider: ethers.JsonRpcProvider },
  {
    OnchainGuard,
    GuardSetup,
  }: { OnchainGuard: ethers.Contract; GuardSetup: ethers.Contract }
): Promise<{
  readonly address: string;
  execTransactions: (transactions: MetaTransaction[]) => Promise<string>;
}> {
  const { chainId } = await provider.getNetwork();
  const safeFactory = await protocolKit.SafeFactory.init({
    provider: provider._getConnection().url,
    signer: PRIVATE_KEY!,
  });

  const safeAccountConfig = {
    owners: [deployer.address],
    threshold: 1,
    to: await GuardSetup.getAddress(),
    data: SafeGuardSetupInterface.encodeFunctionData("setGuard", [
      await OnchainGuard.getAddress(),
    ]),
  };
  const safeAddress = await safeFactory.predictSafeAddress(safeAccountConfig);
  const safe =
    ethers.dataLength(await provider.getCode(safeAddress)) === 0
      ? await safeFactory.deploySafe({ safeAccountConfig })
      : await protocolKit.default.init({
          provider: provider._getConnection().url,
          signer: PRIVATE_KEY!,
          safeAddress,
        });

  return {
    address: safeAddress,
    execTransactions: async (transactions: MetaTransaction[]) => {
      let safeTx = await safe.createTransaction({
        transactions: transactions.map((transaction) => ({
          ...transaction,
          value: ethers.toBeHex(transaction.value ?? 0n),
          data: transaction.data ?? "0x",
        })),
      });

      safeTx = await safe.signTransaction(safeTx);

      const safeTxResponse = await safe.executeTransaction(safeTx);
      return safeTxResponse.hash;
    },
  };
}

async function safe4337Account({
  chain,
  pimlicoUrl,
}: {
  chain: viem.Chain;
  pimlicoUrl: string;
}): Promise<{
  readonly address: string;
  execSpendTransactions: (
    transactions: MetaTransaction[],
    paymaster: string,
    spend: SpendRequest
  ) => Promise<string>;
}> {
  const publicClient = viem.createPublicClient({
    chain,
    transport: viem.http(),
  });

  const bundlerTransport = viem.http(pimlicoUrl, { timeout: 60_000 });
  const pimlicoBundlerClient = pimlico.createPimlicoBundlerClient({
    transport: bundlerTransport,
    entryPoint: permissionless.ENTRYPOINT_ADDRESS_V07,
  });

  const signer = viemAccounts.privateKeyToAccount(
    PRIVATE_KEY! as `0x${string}`
  );
  const account = await permissionlessAccounts.signerToSafeSmartAccount(
    publicClient,
    {
      signer,
      entryPoint: permissionless.ENTRYPOINT_ADDRESS_V07,
      saltNonce: 0n,
      safeVersion: "1.4.1",
    }
  );

  const smartAccountClient = permissionless.createSmartAccountClient({
    chain,
    account,
    entryPoint: permissionless.ENTRYPOINT_ADDRESS_V07,
    bundlerTransport,
    middleware: {
      gasPrice: async () =>
        (await pimlicoBundlerClient.getUserOperationGasPrice()).fast,
    },
  });

  return {
    address: smartAccountClient.account.address,
    execSpendTransactions: async (transactions, paymaster, spend) => {
      const dummyUserOp = await smartAccountClient.prepareUserOperationRequest({
        userOperation: {
          callData: await account.encodeCallData({
            to: ethers.ZeroAddress,
            value: 0n,
            data: "0x",
          }),
          callGasLimit: 1000000n,
        },
      });
      const { userOp, releaseFunds } =
        await paymasterClient.getUserOpPaymasterAndData(
          { ...dummyUserOp, paymaster },
          spend
        );
      userOp.callData = await account.encodeCallData(
        [releaseFunds, ...transactions].map((transaction) => ({
          to: transaction.to as `0x${string}`,
          value: transaction.value ?? 0n,
          data: (transaction.data ?? "0x") as `0x${string}`,
        }))
      );
      userOp.preVerificationGas += 25000n;
      userOp.signature = await account.signUserOperation(userOp as any);
      const userOpHash = await pimlicoBundlerClient.sendUserOperation({
        userOperation: userOp as any,
      });
      const userOpReceipt =
        await pimlicoBundlerClient.waitForUserOperationReceipt({
          hash: userOpHash,
        });
      return userOpReceipt.receipt.transactionHash;
    },
  };
}

async function main() {
  console.log(`deploying contracts with ${deployer.address}...`);

  const contracts = {
    sepolia: {
      EntryPoint: deployed(
        sepolia,
        "EntryPoint",
        EntryPointInterface,
        ENTRYPOINT!
      ),
      USDC: deployed(sepolia, "USDC", ERC20Interface, SEPOLIA_USDC!),
      Paymaster: await deploy(sepolia, "Paymaster", PaymasterFactory, [
        PAYMASTER_OWNER,
        ENTRYPOINT,
        SEPOLIA_CCIP_ROUTER,
      ]),
    },
    baseSepolia: {
      USDC: deployed(baseSepolia, "USDC", ERC20Interface, BASE_SEPOLIA_USDC!),
      OnchainGuard: await deploy(
        baseSepolia,
        "OnchainGuard",
        OnchainGuardFactory,
        [
          1, // 1 second delay
          BASE_SEPOLIA_CCIP_ROUTER,
        ]
      ),
      GuardSetup: await deploy(
        baseSepolia,
        "SafeGuardSetup",
        GuardSetupFactory,
        []
      ),
    },
  };
  console.log(
    "using contracts:",
    Object.entries(contracts).reduce(
      (networks, [network, networkContracts]) => ({
        ...networks,
        [network]: Object.entries(networkContracts).reduce(
          (addresses, [name, contract]) => ({
            ...addresses,
            [name]: contract.target,
          }),
          {}
        ),
      }),
      {}
    )
  );

  console.log("funding paymaster...");
  let etherBalance = await sepolia.provider.getBalance(
    contracts.sepolia.Paymaster
  );
  if (etherBalance < ethers.parseEther("0.01")) {
    const transaction = await deployer
      .connect(sepolia.provider)
      .sendTransaction({
        to: contracts.sepolia.Paymaster,
        value: ethers.parseEther("0.1"),
      });
    console.log(`depositing CCIP Ξ ${transaction.hash}...`);
    await transaction.wait();
    etherBalance += ethers.parseEther("0.1");
  }
  let entryPointBalance = await contracts.sepolia.EntryPoint.balanceOf(
    contracts.sepolia.Paymaster
  );
  if (entryPointBalance < ethers.parseEther("0.1")) {
    const transaction = await contracts.sepolia.EntryPoint.depositTo(
      contracts.sepolia.Paymaster,
      {
        value: ethers.parseEther("1"),
      }
    );
    console.log(`depositing entry point Ξ ${transaction.hash}...`);
    await transaction.wait();
    entryPointBalance += ethers.parseEther("1");
  }
  let usdcBalance = await contracts.sepolia.USDC.balanceOf(
    contracts.sepolia.Paymaster
  );
  if (usdcBalance < ethers.parseUnits("0.1", 6)) {
    const transaction = await contracts.sepolia.USDC.transfer(
      contracts.sepolia.Paymaster,
      ethers.parseUnits("1", 6)
    );
    console.log(`depositing $ ${transaction.hash}...`);
    await transaction.wait();
    usdcBalance += ethers.parseUnits("1", 6);
  }
  {
    const e = ethers.formatEther;
    const u = (x: bigint) => ethers.formatUnits(x, 6);
    console.log(
      `paymaster funded with ${e(etherBalance)}+${e(
        entryPointBalance
      )}Ξ and ${u(usdcBalance)}$`
    );
  }

  const depositor = await safeAccount(baseSepolia, contracts.baseSepolia);
  const spender = await safe4337Account(sepolia);
  console.log("using Safes:");
  console.log(`- Sepolia spender ${spender.address}`);
  console.log(`- Base Sepolia depositor ${depositor.address}`);

  console.log(`funding depositor Safe account ${depositor.address}...`);
  let depositorUsdcBalance = await contracts.baseSepolia.USDC.balanceOf(
    depositor.address
  );
  if (depositorUsdcBalance < ethers.parseUnits("0.1", 6)) {
    const transaction = await contracts.baseSepolia.USDC.transfer(
      depositor.address,
      ethers.parseUnits("1", 6)
    );
    console.log(`funding depositor $ ${transaction.hash}...`);
    await transaction.wait();
    depositorUsdcBalance += ethers.parseUnits("1", 6);
  }
  console.log(
    `depositor funded with ${ethers.formatUnits(depositorUsdcBalance, 6)}$`
  );

  console.log(`preparing depositor Safe account ${depositor.address}...`);
  let depositorTransactions = [];
  if (
    (await contracts.baseSepolia.USDC.allowance(
      depositor.address,
      contracts.baseSepolia.OnchainGuard
    )) < ethers.parseUnits("0.11", 6)
  ) {
    console.log("setting Guard allowance...");
    depositorTransactions.push({
      to: await contracts.baseSepolia.USDC.getAddress(),
      data: await contracts.baseSepolia.USDC.interface.encodeFunctionData(
        "approve",
        [
          await contracts.baseSepolia.OnchainGuard.getAddress(),
          await contracts.baseSepolia.USDC.balanceOf(depositor.address),
        ]
      ),
    });
  }

  if (depositorTransactions.length > 0) {
    const safeTxHash = await depositor.execTransactions(depositorTransactions);
    await baseSepolia.provider.waitForTransaction(safeTxHash);
    console.log(`executed depositor Safe transaction ${safeTxHash}`);
  }

  depositorTransactions = [];
  const setSpenderSelector =
    contracts.baseSepolia.OnchainGuard.interface.getFunction(
      "setSpender"
    )?.selector;
  if (
    !(
      (await contracts.baseSepolia.OnchainGuard.isSpender(
        depositor.address,
        sepolia.chainSelector,
        spender.address
      )) ||
      (await contracts.baseSepolia.OnchainGuard.changeChainAddress(
        depositor.address,
        setSpenderSelector,
        sepolia.chainSelector,
        spender.address,
        true
      )) != 0
    )
  ) {
    console.log("initiating Sepolia spender Safe change...");
    depositorTransactions.push({
      to: await contracts.baseSepolia.OnchainGuard.getAddress(),
      data: contracts.baseSepolia.OnchainGuard.interface.encodeFunctionData(
        "initiateSetChainAddress",
        [setSpenderSelector, sepolia.chainSelector, spender.address, true]
      ),
    });
  }

  if (depositorTransactions.length > 0) {
    const safeTxHash = await depositor.execTransactions(depositorTransactions);
    await baseSepolia.provider.waitForTransaction(safeTxHash);
    console.log(`executed depositor Safe transaction ${safeTxHash}`);
  }

  depositorTransactions = [];
  const setPaymasterSelector =
    contracts.baseSepolia.OnchainGuard.interface.getFunction(
      "setPaymaster"
    )?.selector;
  if (
    !(await contracts.baseSepolia.OnchainGuard.isPaymaster(
      depositor.address,
      sepolia.chainSelector,
      contracts.sepolia.Paymaster
    )) ||
    (await contracts.baseSepolia.OnchainGuard.changeChainAddress(
      depositor.address,
      setPaymasterSelector,
      sepolia.chainSelector,
      await contracts.sepolia.Paymaster.getAddress(),
      true
    )) != 0
  ) {
    console.log("initiating Sepolia Paymaster change...");
    depositorTransactions.push({
      to: await contracts.baseSepolia.OnchainGuard.getAddress(),
      data: contracts.baseSepolia.OnchainGuard.interface.encodeFunctionData(
        "initiateSetChainAddress",
        [
          setPaymasterSelector,
          sepolia.chainSelector,
          await contracts.sepolia.Paymaster.getAddress(),
          true,
        ]
      ),
    });
  }
  if (depositorTransactions.length > 0) {
    const safeTxHash = await depositor.execTransactions(depositorTransactions);
    await baseSepolia.provider.waitForTransaction(safeTxHash);
    console.log(`executed depositor Safe transaction ${safeTxHash}`);
  }

  depositorTransactions = [];
  if (
    !(await contracts.baseSepolia.OnchainGuard.isSpender(
      depositor.address,
      sepolia.chainSelector,
      spender.address
    ))
  ) {
    console.log("allowing Sepolia spender Safe...");
    depositorTransactions.push({
      to: await contracts.baseSepolia.OnchainGuard.getAddress(),
      data: contracts.baseSepolia.OnchainGuard.interface.encodeFunctionData(
        "setSpender",
        [sepolia.chainSelector, spender.address, true]
      ),
    });
  }
  if (depositorTransactions.length > 0) {
    const safeTxHash = await depositor.execTransactions(depositorTransactions);
    await baseSepolia.provider.waitForTransaction(safeTxHash);
    console.log(`executed depositor Safe transaction ${safeTxHash}`);
  }

  depositorTransactions = [];
  if (
    !(await contracts.baseSepolia.OnchainGuard.isPaymaster(
      depositor.address,
      sepolia.chainSelector,
      contracts.sepolia.Paymaster
    ))
  ) {
    console.log("trusting Sepolia Paymaster...");
    depositorTransactions.push({
      to: await contracts.baseSepolia.OnchainGuard.getAddress(),
      data: contracts.baseSepolia.OnchainGuard.interface.encodeFunctionData(
        "setPaymaster",
        [
          sepolia.chainSelector,
          await contracts.sepolia.Paymaster.getAddress(),
          true,
        ]
      ),
    });
  }
  if (depositorTransactions.length > 0) {
    const safeTxHash = await depositor.execTransactions(depositorTransactions);
    await baseSepolia.provider.waitForTransaction(safeTxHash);
    console.log(`executed depositor Safe transaction ${safeTxHash}`);
  }

  console.log(`spending x-chain balance with Safe ${spender.address}...`);
  const spendTransactionHash = await spender.execSpendTransactions(
    [
      {
        to: await contracts.sepolia.USDC.getAddress(),
        data: contracts.sepolia.USDC.interface.encodeFunctionData("transfer", [
          deployer.address,
          ethers.parseUnits("0.1", 6),
        ]),
      },
    ],
    await contracts.sepolia.Paymaster.getAddress(),
    {
      token: await contracts.sepolia.USDC.getAddress(),
      amount: ethers.parseUnits("0.1", 6),
      fund: {
        chainSelector: baseSepolia.chainSelector,
        debitor: await contracts.baseSepolia.OnchainGuard.getAddress(),
        depositor: depositor.address,
        token: await contracts.baseSepolia.USDC.getAddress(),
      },
      chainId: BigInt(sepolia.chain.id),
    }
  );
  console.log(`executed ${spendTransactionHash}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
