import { HttpException, HttpStatus } from '@nestjs/common'

export class TransactionNotFulfilledError extends HttpException {
  constructor(chaindId: number, txId: string) {
    super(`Transaction ${txId} on chain ${chaindId} not fullfilled`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}

export class ProcessorInsufficientNativeTokenBalanceError extends HttpException {
  constructor(chaindId: number, txId: string, collateral: bigint) {
    super(
      `Insufficient native token balance in the processor on chain ${chaindId} to cover the collateral ${collateral} for transaction ${txId}`,
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
}

export class DebitNotFoundError extends HttpException {
  constructor(chainId: number, txId: string, debitIndex: number) {
    super(`Debit ${debitIndex} of transaction ${txId} on chain ${chainId} not found`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}

export class InvalidDebitError extends HttpException {
  constructor(chainId: number, txId: string, debitIndex: number) {
    super(`Debit ${debitIndex} of transaction ${txId} on chain ${chainId} is invalid`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}
