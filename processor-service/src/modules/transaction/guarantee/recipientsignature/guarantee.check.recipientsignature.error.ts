import { HttpException, HttpStatus } from '@nestjs/common'
import { Address } from 'viem'

export class InvalidRecipientSignatureError extends HttpException {
  constructor(recoveredAddress: Address, expectedAddress: Address) {
    super(
      `Invalid Signature. Recovered ${recoveredAddress} but expecting ${expectedAddress}`,
      HttpStatus.UNPROCESSABLE_ENTITY
    )
  }
}

export class RecipientSignatureRequestNotFoundError extends HttpException {
  constructor(id: string) {
    super(`Recipient signature request not found for ID: ${id}`, HttpStatus.NOT_FOUND)
  }
}

export class RecipientSignatureRequestAlreadyExistsError extends HttpException {
  constructor(id: string) {
    super(`Recipient signature request already exists for ID: ${id}`, HttpStatus.CONFLICT)
  }
}

export class RecipientSignatureAlreadyStoredError extends HttpException {
  constructor(id: string) {
    super(`Recipient signature already stored for ID: ${id}`, HttpStatus.CONFLICT)
  }
}
