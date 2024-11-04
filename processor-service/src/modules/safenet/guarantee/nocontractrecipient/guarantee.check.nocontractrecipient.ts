import { Inject, Injectable } from '@nestjs/common'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { GuaranteeCheck } from '../guarantee.check'
import { SafeTransactionService } from '../../../../libs/safe/safe.transaction.service'
import { EthereumService } from '../../../../libs/ethereum/ethereum.service'
import { SafeNotDeployedError } from '../../../../libs/safe/safe.error'
import { SimulationResult } from '../../dto/simulation.dto'

@Injectable()
export class NoContractRecipientGuaranteeCheck extends GuaranteeCheck {
  constructor(
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {
    super('no_contract_recipient')
  }

  async check(request: ExecTransactionDTO): Promise<SimulationResult> {
    const { dataDecoded, destChainId: chainId } = request

    if (dataDecoded.method !== 'transfer') {
      return this.skipped()
    }

    // Extract recipient
    const recipient = dataDecoded.parameters[0].value

    // Check if recipient is a Safe
    try {
      await this.safeTransactionService.loadSafe({ chainId, safeAddress: recipient })
      return this.success()
    } catch (error) {
      if (!(error instanceof SafeNotDeployedError)) {
        return this.failure((<Error>error).message)
      }
    }

    // Check if recipient is a contract
    const code = await this.ethereumService.getCode(chainId, recipient)
    if (code) {
      return this.failure(`Recipient ${recipient} is not a contract or a Safe`)
    }

    return this.success()
  }
}
