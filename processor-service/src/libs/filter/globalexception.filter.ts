import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common'
import { Logger } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name)

  catch(exception: Error, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse()
    const request = ctx.getRequest()

    if (host.getType() === 'http') {
      // Handle HTTP exceptions
      const statusCode = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR
      const context = exception instanceof DomainException ? exception.context : {}
      const is500 = statusCode >= HttpStatus.INTERNAL_SERVER_ERROR

      this.logger.error({
        statusCode,
        path: request.url,
        msg: exception.message,
        ...context,
        ...(is500 && { stack: exception.stack })
      })

      // Only show message if status < 500 to avoid leaking sensitive information
      const message = !is500 ? exception.message : 'Internal server error'

      response.status(statusCode).json({
        timestamp: new Date().toISOString(),
        path: request.url,
        statusCode,
        message,
        context
      })
    } else {
      // Handle non-HTTP exceptions (e.g., from schedulers, connections, etc.)
      this.logger.error({
        msg: `Unhandled exception: ${exception.message}`,
        name: exception.name,
        stack: exception.stack
      })
    }
  }
}
