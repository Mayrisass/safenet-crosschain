import { HttpException, HttpStatus } from '@nestjs/common'
import { ZodError, ZodIssue } from 'zod'

const formatZodIssue = (issue: ZodIssue): string => {
  const { path, message } = issue
  const pathString = path.join('.')
  return `${pathString}: ${message}`
}

const formatZodError = (error: ZodError): string => {
  const { issues } = error
  if (issues.length) {
    const currentIssue = issues[0]

    return formatZodIssue(currentIssue)
  }
  return 'unknown error'
}

export class ZodValidationError extends HttpException {
  constructor(error: ZodError) {
    super(`Validation failed: ${formatZodError(error)}`, HttpStatus.BAD_REQUEST)
  }
}
