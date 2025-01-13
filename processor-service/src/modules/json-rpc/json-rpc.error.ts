import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'

export class NetworkNotSupportedError extends DomainException {
  constructor(chainId: number) {
    super('Network is not supported', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { chainId }
    })
  }
}
