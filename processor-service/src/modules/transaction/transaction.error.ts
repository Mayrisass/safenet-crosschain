import { HttpException, HttpStatus } from '@nestjs/common'
import { Address, Hash } from 'viem'

import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { SimulationResultDTO } from './dto/simulation.dto'

export class ProcessorInsufficientBalanceError extends HttpException {
  constructor(token: Address, chaindId: number) {
    super(
      `Insufficient balance in the processor pool for token ${token} on chain ${chaindId}`,
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
}

export class FundsSourceNotFoundError extends HttpException {
  constructor(safe: Address) {
    super(`No funds available on source chains for safe ${safe}`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}

export class NoGuardError extends HttpException {
  constructor(account: Address, guard: Address, chaindId: number) {
    super(`Guard ${guard} not enabled on account ${account} on chain ${chaindId}`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}

export class InsufficientAllowanceError extends HttpException {
  constructor(account: Address, spender: Address, token: Address, chaindId: number) {
    super(
      `Insufficient allowance for token ${token} from account ${account} toward spender ${spender} on chain ${chaindId}`,
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
}

export class InvalidGuaranteeIdError extends HttpException {
  constructor(guaranteeId: string) {
    super(`No Guarantee implementation found for ID: ${guaranteeId}`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}

export class SkipExecutionConfirmationMissingError extends HttpException {
  constructor({ chainId, safe, safeTxHash }: ExecTransactionRequestDTO) {
    super(
      `Skipping execution due to missing confirmations for safe ${safe} and safeTxHash ${safeTxHash} on chain ${chainId}`,
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
}

export class SkipExecutionError extends HttpException {
  constructor(simulation: SimulationResultDTO) {
    super(
      `Skipping execution due to a pending or failed guarantee: ${JSON.stringify(simulation)}`,
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
}

export class EventAlreadyProcessedError extends HttpException {
  constructor(chainId: number, safeTxHash: Hash) {
    super(`Event already processed for transaction ${safeTxHash} on chain ${chainId}`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}
