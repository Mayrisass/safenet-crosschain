import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { Address, Hash } from 'viem'

export class TransactionNotFoundException extends DomainException {
  constructor(attestationHash: Hash) {
    super('Transaction not found', { suggestedHttpStatus: HttpStatus.NOT_FOUND, context: { attestationHash } })
  }
}

export class DebitNotFoundException extends DomainException {
  constructor(settlementHash: Hash, chainId: number) {
    super('Debit not found', { suggestedHttpStatus: HttpStatus.NOT_FOUND, context: { settlementHash, chainId } })
  }
}

export class ChallengeNotFoundException extends DomainException {
  constructor(settlementHash: Hash, chainId: number) {
    super('Challenge not found', { suggestedHttpStatus: HttpStatus.NOT_FOUND, context: { settlementHash, chainId } })
  }
}

export class SafeAddressMismatchError extends DomainException {
  constructor(debitId: string, settlementHash: Hash, chainId: number, safe: Address, expectedSafe: Address) {
    super('Safe address mismatch', {
      suggestedHttpStatus: HttpStatus.BAD_REQUEST,
      context: { debitId, settlementHash, chainId, safe, expectedSafe }
    })
  }
}

export class InvalidAmountError extends DomainException {
  constructor(debitId: string, settlementHash: Hash, chainId: number, totalAmountSpend: bigint, debitAmount: bigint) {
    super('Invalid amount', {
      suggestedHttpStatus: HttpStatus.BAD_REQUEST,
      context: { debitId, settlementHash, chainId, totalAmountSpend, debitAmount }
    })
  }
}

export class InvalidDebitFeeError extends DomainException {
  constructor(debitId: string, settlementHash: Hash, chainId: number, debitFee: bigint, expectedFee: bigint) {
    super('Invalid debit fee', {
      suggestedHttpStatus: HttpStatus.BAD_REQUEST,
      context: { debitId, settlementHash, chainId, debitFee, expectedFee }
    })
  }
}

export class InvalidDebitFeeBeneficiaryError extends DomainException {
  constructor(
    debitId: string,
    settlementHash: Hash,
    chainId: number,
    debitFeeBeneficiary: Address,
    expectedFeeBeneficiary: Address
  ) {
    super('Invalid debit fee beneficiary', {
      suggestedHttpStatus: HttpStatus.BAD_REQUEST,
      context: { debitId, settlementHash, chainId, debitFeeBeneficiary, expectedFeeBeneficiary }
    })
  }
}

export class InsufficientFundsError extends DomainException {
  constructor(chainId: number, address: Address, required: bigint, available: bigint) {
    super('Insufficient funds', {
      suggestedHttpStatus: HttpStatus.BAD_REQUEST,
      context: { chainId, address, required, available }
    })
  }
}
