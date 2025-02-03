import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'

export class TokenNotFoundException extends DomainException {
  constructor(tokenAddress: string, chainId: number) {
    super('Token Not found', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { tokenAddress, chainId }
    })
  }
}
