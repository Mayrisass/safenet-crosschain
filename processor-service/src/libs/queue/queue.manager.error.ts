import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'

export class QueueAlreadyRegisteredError extends DomainException {
  constructor(queueName: string) {
    super('Queue already registered', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { queueName }
    })
  }
}
