import { Inject, Injectable } from '@nestjs/common'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { GuaranteeCheck } from '../guarantee.check'
import { SafeTransactionService } from '../../../../libs/safe/safe.transaction.service'
import { SimulationResult } from '../../dto/simulation.dto'

@Injectable()
export class NoDelegateCallGuaranteeCheck extends GuaranteeCheck {
  constructor(
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {
    super('no_delegatecall')
  }

  async check(request: ExecTransactionDTO): Promise<SimulationResult> {
    if (request.operation === '0') {
      return this.success()
    }

    const knownContract = await this.safeTransactionService.getKnownContracts(request.destChainId, request.to)
    if (!knownContract || (knownContract && !knownContract.trustedForDelegateCall)) {
      return this.failure(`Contract ${request.to} not trusted for delegate call`)
    }

    return this.success()
  }
}
