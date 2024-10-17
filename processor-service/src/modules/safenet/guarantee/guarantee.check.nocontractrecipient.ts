import { Inject, Injectable } from '@nestjs/common'
import { ExecTransactionDTO } from '../dto/exectransaction.dto'
import { GuaranteeCheck } from './guarantee.check'
import { GuaranteeCheckError } from '../safenet.error'
import { SafeTransactionService } from '../../../libs/safe/safe.transaction.service'
import { EthereumService } from '../../../libs/ethereum/ethereum.service'
import { SafeNotDeployedError } from '../../../libs/safe/safe.error'

@Injectable()
export class NoContractRecipientGuaranteeCheck implements GuaranteeCheck {
  id = 'no_contract_recipient'

  constructor(
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {}

  async check(request: ExecTransactionDTO): Promise<boolean> {
    const { dataDecoded, destChainId: chainId } = request

    if (dataDecoded.method !== 'transfer') {
      return true
    }

    // Extract recipient
    const recipient = dataDecoded.parameters[0].value

    // Check if recipient is a Safe
    try {
      await this.safeTransactionService.loadSafe({ chainId, safeAddress: recipient })
      return true
    } catch (error) {
      if (!(error instanceof SafeNotDeployedError)) {
        throw error
      }
    }

    // Check if recipient is a contract
    const code = await this.ethereumService.getCode(chainId, recipient)
    if (code) {
      throw new GuaranteeCheckError('no_contract_recipient', `Recipient ${recipient} is not a contract or a Safe`)
    }

    return true
  }
}
