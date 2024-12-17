import { Inject, Injectable } from '@nestjs/common'
import { SafeTransactionService } from '@safe-global/safenet-nestjs-shared'

import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { SimulationResult } from '../../dto/simulation.dto'
import { GuaranteeCheck } from '../guarantee.check'

@Injectable()
export class NoDelegateCallGuaranteeCheck extends GuaranteeCheck {
  constructor(
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {
    super('no_delegatecall')
  }

  async check(request: ExecTransactionDTO): Promise<SimulationResult> {
    if (request.safeTx.operation === '0') {
      return this.success()
    }

    const knownContract = await this.safeTransactionService.getKnownContracts(request.chainId, request.safeTx.to)
    if (!knownContract || (knownContract && !knownContract.trustedForDelegateCall)) {
      return this.failure(`Contract ${request.safeTx.to} not trusted for delegate call`)
    }

    return this.success()
  }
}
