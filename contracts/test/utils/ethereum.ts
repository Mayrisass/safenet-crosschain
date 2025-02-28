import { ethers } from 'ethers'

async function getBlockTimestamp(provider: ethers.JsonRpcProvider, blockNumber?: number): Promise<number | undefined> {
  const block = await provider.getBlock(blockNumber ?? (await provider.getBlockNumber()))
  return block?.timestamp
}

export { getBlockTimestamp }
