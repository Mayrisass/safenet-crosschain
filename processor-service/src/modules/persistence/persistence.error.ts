import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { FindOptionsWhere } from 'typeorm'
import { Address } from 'viem'

import { SafenetTransactionChallengeEntity } from './entity/safenet-transaction-challenge.entity'
import { SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'

export class AccountAlreadyExistException extends DomainException {
  constructor(handle: string) {
    super('Account already exists', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { handle }
    })
  }
}

export class AccountNotFoundException extends DomainException {
  constructor(handle: string) {
    super('Account not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { handle }
    })
  }
}

export class SafeAlreadyExistException extends DomainException {
  constructor(safe: Address) {
    super('Safe already recorded', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { safe }
    })
  }
}

export class SafeNotFoundException extends DomainException {
  constructor(safe: Address, chainId: number) {
    super('Safe not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { safe, chainId }
    })
  }
}

export class TransactionNotFoundException extends DomainException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionEntity>) {
    super('Transaction not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { criteria }
    })
  }
}

export class SettlementNotFoundException extends DomainException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionDebitEntity>) {
    super('Settlement not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { criteria }
    })
  }
}

export class ChallengeNotFoundException extends DomainException {
  constructor(criteria: FindOptionsWhere<SafenetTransactionChallengeEntity>) {
    super('Challenge not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { criteria }
    })
  }
}
export class GuaranteeAlreadyActiveException extends DomainException {
  constructor(safe: Address, guarantee: Address) {
    super('Guarantee already active', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { safe, guarantee }
    })
  }
}

export class GuaranteeNotFoundException extends DomainException {
  constructor(safe: Address, guarantee: Address) {
    super('Guarantee not found', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { safe, guarantee }
    })
  }
}

export class InvalidTimeWindowException extends DomainException {
  constructor(from: Date, to: Date) {
    super('Invalid time window', {
      suggestedHttpStatus: HttpStatus.BAD_REQUEST,
      context: { from, to }
    })
  }
}
