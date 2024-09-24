import { PipeTransform, BadRequestException } from '@nestjs/common'
import { ZodError, ZodIssue, ZodSchema } from 'zod'

const formatZodIssue = (issue: ZodIssue): string => {
  const { path, message } = issue
  const pathString = path.join('.')
  return `${pathString}: ${message}`
}

const formatZodError = (error: ZodError): string | undefined => {
  const { issues } = error
  if (issues.length) {
    const currentIssue = issues[0]

    return formatZodIssue(currentIssue)
  }
}

export class ZodValidationPipe implements PipeTransform {
  constructor(private schema: ZodSchema) {}

  transform(value: unknown) {
    try {
      const parsedValue = this.schema.parse(value)
      return parsedValue
    } catch (error) {
      throw new BadRequestException(`Validation failed: ${formatZodError(error as ZodError)}`)
    }
  }
}
