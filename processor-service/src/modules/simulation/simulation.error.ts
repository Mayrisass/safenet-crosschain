import { HttpStatus } from '@nestjs/common'
import { DomainException } from '@safe-global/safenet-nestjs-shared'

export class SimulationError<Req> extends DomainException {
  constructor(req: Req, errorStatus: number, errorMessage: string | undefined) {
    super('Simulation failed', {
      suggestedHttpStatus: HttpStatus.INTERNAL_SERVER_ERROR,
      context: {
        req,
        errorStatus,
        errorMessage
      }
    })
  }
}
