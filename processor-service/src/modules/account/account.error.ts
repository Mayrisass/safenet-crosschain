import { Address, Hash } from 'viem'

export class StorageProofMismatchError extends Error {
  constructor(chainId: number, safeAddress: Address, currentStorageProof: Hash, expectedStorageProof: Hash) {
    super(
      `Storage proof mismatch for safe ${safeAddress} on chain ${chainId}:` +
        ` currentStorageProof: ${currentStorageProof}, expectedStorageProof: ${expectedStorageProof}`
    )
  }
}
