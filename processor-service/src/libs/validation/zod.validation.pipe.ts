import { PipeTransform } from '@nestjs/common'
import { ZodError, ZodSchema } from 'zod'

import { ZodValidationError } from './zod.error'

export class ZodValidationPipe implements PipeTransform {
  constructor(private schema: ZodSchema) {}

  transform(value: unknown) {
    const { error, data, success } = this.schema.safeParse(value)
    if (!success) {
      throw new ZodValidationError(error as ZodError)
    }
    return data
  }
}
