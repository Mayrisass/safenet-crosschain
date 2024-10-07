import { ZodValidationError } from '../validation/zod.error'
import { ZodError } from 'zod'

export class InvalidConfigurationError extends ZodValidationError {
  constructor(error: ZodError) {
    super(error)
  }
}
