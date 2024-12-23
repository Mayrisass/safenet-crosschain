import { ExceptionFilter, Catch, ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common'
import { Logger } from '@nestjs/common'

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name)

  catch(exception: Error, host: ArgumentsHost) {
    const ctx = host.switchToHttp()
    const response = ctx.getResponse()
    const request = ctx.getRequest()

    if (host.getType() === 'http') {
      // Handle HTTP exceptions
      const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR
      const is500 = status >= HttpStatus.INTERNAL_SERVER_ERROR

      this.logger.error({
        msg: exception.message,
        status,
        path: request.url,
        ...(is500 && { stack: exception.stack })
      })

      // Only show message if status < 500 to avoid leaking sensitive information
      const msg = !is500 ? exception.message : 'Internal server error'

      response.status(status).json({
        timestamp: new Date().toISOString(),
        path: request.url,
        statusCode: status,
        message: msg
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
