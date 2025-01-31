import { HttpStatus } from '@nestjs/common'
import { Address, Hex } from 'viem'

import { DomainException } from '../exception'

export class SafeNotDeployedError extends DomainException {
  constructor(chainId: number, safe: Address) {
    super('Safe not deployed', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { chainId, safe }
    })
  }
}

export class AccountDeploymentError extends DomainException {
  constructor(chainId: number) {
    super('Could not create account deployment transaction', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId }
    })
  }
}

export class TransactionNotFoundError extends DomainException {
  constructor(chainId: number, safeTxHash: Hex) {
    super('Safe Transaction not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { chainId, safeTxHash }
    })
  }
}

export class InvalidSafeTxHashError extends DomainException {
  constructor(safeTxHash: string) {
    super('Invalid safeTxHash', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { safeTxHash }
    })
  }
}
