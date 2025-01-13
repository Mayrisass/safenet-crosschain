import { HttpStatus } from '@nestjs/common'
import { Address } from 'viem'

import { DomainException } from '../exception'

export class SafeNotDeployedError extends DomainException {
  constructor(chainId: number, safe: Address) {
    super('Safe not deployed', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { chainId, safe }
    })
  }
}
