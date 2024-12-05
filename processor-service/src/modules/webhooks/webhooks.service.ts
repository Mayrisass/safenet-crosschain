import { Inject, Injectable, Logger } from '@nestjs/common'

import { TransactionService } from '../transaction/transaction.service'
import { NewConfirmationEventDTO, PendingMultisigTxEventDTO } from './dto/webhooks.event.dto'

@Injectable()
export class WebhooksService {
  private logger: Logger = new Logger(WebhooksService.name)

  constructor(
    @Inject(TransactionService)
    private readonly transactionService: TransactionService
  ) {}

  /**
   * Enqueue a Safenet Transaction Execution task from a NEW_CONFIRMATION webhook event
   * @param event - The new confirmation event
   */
  async handleNewConfirmation(event: NewConfirmationEventDTO): Promise<void> {
    await this.transactionService.addTransactionToExecutionQueue({
      chainId: event.chainId,
      safe: event.address,
      safeTxHash: event.safeTxHash
    })
  }

  /**
   * Enqueue a Safenet Transaction Execution task from a PENDING_MULTISIG_TRANSACTION webhook event
   * @param event - The pending multisig transaction event
   */
  async handlePendingMultisigTx(event: PendingMultisigTxEventDTO): Promise<void> {
    await this.transactionService.addTransactionToExecutionQueue({
      chainId: event.chainId,
      safe: event.address,
      safeTxHash: event.safeTxHash
    })
  }
}
