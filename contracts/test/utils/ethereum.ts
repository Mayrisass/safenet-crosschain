import { HardhatEthersProvider } from '@nomicfoundation/hardhat-ethers/internal/hardhat-ethers-provider'
import { ethers } from 'ethers'

async function getBlockTimestamp(
  provider: ethers.JsonRpcProvider | HardhatEthersProvider,
  blockNumber?: number
): Promise<number | undefined> {
  const block = await provider.getBlock(blockNumber ?? (await provider.getBlockNumber()))
  return block?.timestamp
}

export { getBlockTimestamp }
