import { HttpStatus } from '@nestjs/common'

import { DomainException } from '../exception/domain.exception'

export class QueueAlreadyRegisteredError extends DomainException {
  constructor(queueName: string) {
    super('Queue already registered', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { queueName }
    })
  }
}
