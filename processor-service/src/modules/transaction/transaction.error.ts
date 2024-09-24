import { HttpException, HttpStatus } from '@nestjs/common'

export class TransactionNotFoundException extends HttpException {
  constructor(id: string) {
    super(`Transaction ${id} not found`, HttpStatus.NOT_FOUND)
  }
}
