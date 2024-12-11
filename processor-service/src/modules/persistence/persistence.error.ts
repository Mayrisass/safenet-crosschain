import { HttpException, HttpStatus } from '@nestjs/common'
import { FindOptionsWhere } from 'typeorm'
import { Address } from 'viem'

import { SafenetTransactionEntity, SafenetTransactionFundsSettlementEntity } from './entity/safenet-transaction.entity'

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
  constructor(safe: Address) {
    super(`Safe ${safe} not found`, HttpStatus.NOT_FOUND)
  }
}

export class TransactionNotFoundException extends HttpException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionEntity>) {
    super(`Transaction ${JSON.stringify(criteria)} not found`, HttpStatus.NOT_FOUND)
  }
}
export class SettlementNotFoundException extends HttpException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionFundsSettlementEntity>) {
    super(`Settlement ${JSON.stringify(criteria)} not found`, HttpStatus.NOT_FOUND)
  }
}
