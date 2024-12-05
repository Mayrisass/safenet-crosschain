import { ZodError } from 'zod'

import { ZodValidationError } from '../validation/zod.error'

export class InvalidConfigurationError extends ZodValidationError {
  constructor(error: ZodError) {
    super(error)
  }
}
