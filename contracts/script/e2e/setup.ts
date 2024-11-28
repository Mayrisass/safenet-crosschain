import { ethers } from "hardhat";

import { deployGuard, deployMintableERC20, deploySafe } from "../../deploy";

const {
  GUARD_MANAGER_ADDRESS,
  GUARD_DELAY,
  E2E_GUARD_MANAGER_PRIVATE_KEY,
  E2E_PROCESSOR_ADDRESS,
} = process.env;

async function main() {
  const {
    guard,
    options: {
      manager: managerAddress,
    },
  } = await deployGuard({
    manager: GUARD_MANAGER_ADDRESS,
    delay: GUARD_DELAY,
  });
  console.log(`Guard deployed at ${guard.target}`);

  const [deployer] = await ethers.getSigners();
  const manager = E2E_GUARD_MANAGER_PRIVATE_KEY
    ? new ethers.Wallet(E2E_GUARD_MANAGER_PRIVATE_KEY, ethers.provider)
    : deployer;
  if (await manager.getAddress() !== managerAddress) {
    throw new Error(`manager private key does not match configured manager address`);
  }
  const processor = E2E_PROCESSOR_ADDRESS ?? await deployer.getAddress();

  const {
    safeL2,
    compatibilityFallbackHandler,
    safeProxyFactory,
  } = await deploySafe();
  console.log(`SafeL2 deployed at ${safeL2.target}`);

  const initializer = safeL2.interface.encodeFunctionData("setup", [
    [processor],
    1,
    ethers.ZeroAddress,
    "0x",
    compatibilityFallbackHandler.target,
    ethers.ZeroAddress,
    0,
    ethers.ZeroAddress,
  ]);
  const saltNonce = 0;
  const processorSafe = ethers.getCreate2Address(
    await safeProxyFactory.getAddress(),
    ethers.solidityPackedKeccak256(
      ["bytes32", "uint256"],
      [ethers.keccak256(initializer), saltNonce],
    ),
    ethers.solidityPackedKeccak256(
      ["bytes", "uint256"],
      [await safeProxyFactory.proxyCreationCode(), await safeL2.getAddress()],
    ),
  );
  const processorSafeCode = await ethers.provider.getCode(processorSafe);
  if (ethers.dataLength(processorSafeCode) === 0) {
    const processorSafeCreation = await safeProxyFactory.createProxyWithNonce(safeL2, initializer, saltNonce);
    await processorSafeCreation.wait();
  }
  console.log(`processor Safe deployed at ${processorSafe}`);

  for (
    const [symbol, decimals] of [
      ["USDC", 6],
      ["DAI", 18],
    ] as const
  ) {
    const { token } = await deployMintableERC20({ symbol, decimals });
    console.log(`${symbol} deployed at ${token.target}`);
    const minting = await token.mint(processorSafe, ethers.parseUnits("100000.0", decimals));
    await minting.wait();
    const balance = ethers.formatUnits(await token.balanceOf(processorSafe), decimals);
    console.log(`processor Safe ${processorSafe} funded with ${balance} ${symbol}`);
  }

  const processorApproval = await guard.connect(manager).approveProcessor(processor);
  await processorApproval.wait();
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
