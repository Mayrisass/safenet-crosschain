import { Contract, ContractFactory, ethers, Signer } from "ethers";

const SAFE_SINGLETON_PROXY = "0x914d7Fec6aaC8cd542e72Bca78B30650d45643d7";

export async function create2Deploy(
  signer: Signer,
  factory: ContractFactory,
  args: unknown[] = [],
  salt: bigint = 0n,
): Promise<Contract> {
  const bytecode = ethers.concat([factory.bytecode, factory.interface.encodeDeploy(args)]);
  const address = ethers.getCreate2Address(SAFE_SINGLETON_PROXY, ethers.toBeHex(salt, 32), ethers.keccak256(bytecode));
  const contract = factory.attach(address).connect(signer) as ethers.Contract;

  const code = await signer.provider!.getCode(address);
  if (code !== "0x") {
    console.log(`contract already deployed to ${address}`);
    return contract;
  }

  const transaction = await signer.sendTransaction({
    to: SAFE_SINGLETON_PROXY,
    data: ethers.solidityPacked(["uint256", "bytes"], [salt, bytecode]),
  });
  console.log(`deploying contract ${transaction.hash}...`);

  await transaction.wait();
  console.log(`contract deployed to ${address}`);

  return contract;
}
