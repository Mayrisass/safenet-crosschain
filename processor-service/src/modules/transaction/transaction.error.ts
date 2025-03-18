import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'

import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { SimulationResultDTO } from './dto/simulation.dto'

export class LPInsufficientBalanceError extends DomainException {
  constructor(token: Address, chaindId: number, balance: bigint, cap: number, spends: bigint) {
    super('Insufficient balance in the processor pool', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { token, chaindId, balance, cap, spends }
    })
  }
}

export class FundsSourceNotFoundError extends DomainException {
  constructor(safe: Address) {
    super('No funds available on source chains for safe', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { safe }
    })
  }
}

export class NoGuardError extends DomainException {
  constructor(account: Address, guard: Address, chaindId: number) {
    super('Guard not enabled on account', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { account, guard, chaindId }
    })
  }
}

export class InsufficientAllowanceError extends DomainException {
  constructor(account: Address, spender: Address, token: Address, chaindId: number) {
    super('Insufficient allowance', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { account, spender, token, chaindId }
    })
  }
}

export class InvalidGuaranteeIdError extends DomainException {
  constructor(guaranteeId: string) {
    super('No Guarantee implementation found for ID', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { guaranteeId }
    })
  }
}

export class SkipExecutionConfirmationMissingError extends DomainException {
  constructor({ chainId, safe, safeTxHash }: ExecTransactionRequestDTO) {
    super('Skipping execution due to missing confirmations', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, safe, safeTxHash }
    })
  }
}

export class SkipExecutionError extends DomainException {
  constructor(simulation: SimulationResultDTO) {
    super('Skipping execution due to a pending or failed guarantee', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { simulation }
    })
  }
}

export class EventAlreadyProcessedError extends DomainException {
  constructor(chainId: number, safeTxHash: string) {
    super('Event already processed', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, safeTxHash }
    })
  }
}

export class InvalidSafenetTransactionError extends DomainException {
  constructor(chainId: number, safeTxHash: string, message: string, context?: Record<string, any>) {
    super('Invalid Safenet transaction', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, safeTxHash, message, ...context }
    })
  }
}

export class TransactionAlreadyProcessedError extends DomainException {
  constructor(chainId: number, safeTxHash: string) {
    super('Transaction already processed', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId, safeTxHash }
    })
  }
}
