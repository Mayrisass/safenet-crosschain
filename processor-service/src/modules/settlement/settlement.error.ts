import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'

export class TransactionNotFulfilledError extends DomainException {
  constructor(chaindId: number, txId: string) {
    super('Transaction not fullfilled', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chaindId, txId }
    })
  }
}

export class ProcessorInsufficientNativeTokenBalanceError extends DomainException {
  constructor(chaindId: number, txId: string, collateral: bigint) {
    super('Insufficient native token balance in the processor to cover the collateral', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chaindId, txId, collateral }
    })
  }
}

export class DebitNotFoundError extends DomainException {
  constructor(chainId: number, txId: string, debitIndex: number) {
    super('Debit not found', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, txId, debitIndex }
    })
  }
}

export class InvalidDebitError extends DomainException {
  constructor(chainId: number, txId: string, debitIndex: number) {
    super('Debit is invalid', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, txId, debitIndex }
    })
  }
}

export class DebitNotExecutableError extends DomainException {
  constructor(chaindId: number, debitId: string) {
    super(`Debit is not executable`, {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chaindId, debitId }
    })
  }
}
