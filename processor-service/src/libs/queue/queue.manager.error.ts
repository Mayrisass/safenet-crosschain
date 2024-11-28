import { HttpException } from '@nestjs/common'
import { HttpStatus } from '@nestjs/common'

export class QueueAlreadyRegisteredError extends HttpException {
  constructor(queueName: string) {
    super(`Queue ${queueName} already registered`, HttpStatus.CONFLICT)
  }
}
