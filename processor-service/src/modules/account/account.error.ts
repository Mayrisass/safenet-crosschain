import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { Address, Hash } from 'viem'

export class StorageProofMismatchError extends DomainException {
  constructor(chainId: number, safeAddress: Address, currentStorageProof: Hash, expectedStorageProof: Hash) {
    super('Storage proof mismatch found on safe', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, safeAddress, currentStorageProof, expectedStorageProof }
    })
  }
}

export class ContractsNotDeployedExeption extends DomainException {
  constructor() {
    super('Contracts not deployed', {
      suggestedHttpStatus: HttpStatus.INTERNAL_SERVER_ERROR
    })
  }
}

export class SafeNotEligibleForBetaAccessError extends DomainException {
  constructor(safe: Address, owners: Address[]) {
    super('Safe not eligible for beta access list', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { safe, owners }
    })
  }
}
