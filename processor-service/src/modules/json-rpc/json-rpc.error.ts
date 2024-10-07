import { HttpException, HttpStatus } from '@nestjs/common'

export class NetworkNotSupportedError extends HttpException {
  constructor(chainId: number) {
    super(`Network ${chainId} is not supported`, HttpStatus.UNPROCESSABLE_ENTITY)
  }
}
