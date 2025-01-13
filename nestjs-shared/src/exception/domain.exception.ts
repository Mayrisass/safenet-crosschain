import { HttpStatus } from '@nestjs/common'
import { HttpException } from '@nestjs/common'

type DomainExceptionParams = {
  suggestedHttpStatus?: HttpStatus
  context?: Record<string, any>
}

/**
 * Domain exception
 * @description Exception that is not related to the technical stack
 * @constructor
 * @param message - The message of the exception (preferably static string)
 * @param params - The parameters of the exception
 * @param params.suggestedHttpStatus - The status of the exception (default: 400 BAD_REQUEST)
 * @param params.context - Optional context data for the exception
 */
export class DomainException extends HttpException {
  readonly context?: Record<string, any>

  constructor(message: string, params?: DomainExceptionParams) {
    super(message, params?.suggestedHttpStatus || HttpStatus.BAD_REQUEST)
    this.context = params?.context
  }
}
