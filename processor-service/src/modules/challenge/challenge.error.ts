import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'

export class InsufficientETHBalanceError extends DomainException {
  constructor(chainId: number, safeAddress: Address, balance: bigint, required: bigint) {
    super('Insufficient ETH balance', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: {
        chainId,
        safeAddress,
        balance,
        required
      }
    })
  }
}
