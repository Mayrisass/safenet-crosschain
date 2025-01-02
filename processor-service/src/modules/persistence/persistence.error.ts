import { HttpException, HttpStatus } from '@nestjs/common'
import { FindOptionsWhere } from 'typeorm'
import { Address } from 'viem'

import { SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'

export class AccountAlreadyExistException extends HttpException {
  constructor(handle: string) {
    super(`Account ${handle} already exists`, HttpStatus.CONFLICT)
  }
}

export class AccountNotFoundException extends HttpException {
  constructor(handle: string) {
    super(`Account ${handle} not found`, HttpStatus.NOT_FOUND)
  }
}

export class SafeAlreadyExistException extends HttpException {
  constructor(safe: Address) {
    super(`Safe ${safe} already recorded`, HttpStatus.CONFLICT)
  }
}

export class SafeNotFoundException extends HttpException {
  constructor(safe: Address, chainId: number) {
    super(`Safe ${safe} not found on chain ${chainId}`, HttpStatus.NOT_FOUND)
  }
}

export class TransactionNotFoundException extends HttpException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionEntity>) {
    super(`Transaction ${JSON.stringify(criteria)} not found`, HttpStatus.NOT_FOUND)
  }
}
export class SettlementNotFoundException extends HttpException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionDebitEntity>) {
    super(`Settlement ${JSON.stringify(criteria)} not found`, HttpStatus.NOT_FOUND)
  }
}

export class GuaranteeAlreadyActiveException extends HttpException {
  constructor(safe: Address, guarantee: Address) {
    super(`Guarantee ${guarantee} already active for safe ${safe}`, HttpStatus.CONFLICT)
  }
}

export class GuaranteeNotFoundException extends HttpException {
  constructor(safe: Address, guarantee: Address) {
    super(`Guarantee ${guarantee} not found for safe ${safe}`, HttpStatus.NOT_FOUND)
  }
}

export class InvalidTimeWindowException extends HttpException {
  constructor(from: Date, to: Date) {
    super(`Invalid time window: from ${from} to ${to}`, HttpStatus.BAD_REQUEST)
  }
}
