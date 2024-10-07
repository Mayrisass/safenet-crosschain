import { PipeTransform } from '@nestjs/common'
import { ZodError, ZodSchema } from 'zod'
import { ZodValidationError } from './zod.error'

export class ZodValidationPipe implements PipeTransform {
  constructor(private schema: ZodSchema) {}

  transform(value: unknown) {
    try {
      const parsedValue = this.schema.parse(value)
      return parsedValue
    } catch (error) {
      throw new ZodValidationError(error as ZodError)
    }
  }
}
