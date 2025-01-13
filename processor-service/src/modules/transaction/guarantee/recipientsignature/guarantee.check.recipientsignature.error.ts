import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'

export class InvalidRecipientSignatureError extends DomainException {
  constructor(recoveredAddress: Address, expectedAddress: Address) {
    super('Invalid Signature', {
      suggestedHttpStatus: HttpStatus.UNPROCESSABLE_ENTITY,
      context: { recoveredAddress, expectedAddress }
    })
  }
}

export class RecipientSignatureRequestNotFoundError extends DomainException {
  constructor(id: string) {
    super('Recipient signature request not found for ID', {
      suggestedHttpStatus: HttpStatus.NOT_FOUND,
      context: { id }
    })
  }
}

export class RecipientSignatureRequestAlreadyExistsError extends DomainException {
  constructor(id: string) {
    super('Recipient signature request already exists', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { id }
    })
  }
}

export class RecipientSignatureAlreadyStoredError extends DomainException {
  constructor(id: string) {
    super('Recipient signature already stored', {
      suggestedHttpStatus: HttpStatus.CONFLICT,
      context: { id }
    })
  }
}
