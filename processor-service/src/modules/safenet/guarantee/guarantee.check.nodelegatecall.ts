import { Inject, Injectable } from '@nestjs/common'
import { ExecTransactionDTO } from '../dto/exectransaction.dto'
import { GuaranteeCheck } from './guarantee.check'
import { GuaranteeCheckError } from '../safenet.error'
import { SafeTransactionService } from '../../../libs/safe/safe.transaction.service'

@Injectable()
export class NoDelegateCallGuaranteeCheck implements GuaranteeCheck {
  id = 'no_delegatecall'

  constructor(
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {}

  async check(request: ExecTransactionDTO): Promise<boolean> {
    if (request.operation === '0') {
      return true
    }

    const knownContract = await this.safeTransactionService.getKnownContracts(request.destChainId, request.to)
    if (knownContract && !knownContract.trustedForDelegateCall) {
      throw new GuaranteeCheckError('no_delegatecall', `Contract ${request.to} not trusted for delegate call`)
    }

    return true
  }
}
