import { Inject, Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import { Address, Hash } from 'viem'

import { AccountPersistence } from '../persistence/account.persistence'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import { TransactionService } from './transaction.service'

@Injectable()
export class TransactionScheduler {
  private readonly logger = new Logger(TransactionScheduler.name)

  constructor(
    @Inject(AccountPersistence)
    private readonly accountPersistence: AccountPersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(TransactionService)
    private readonly transactionService: TransactionService,
    @Inject(TransactionMultisigTxParser)
    private readonly transactionMultisigTxParser: TransactionMultisigTxParser
  ) {}

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async findAndEnqueuePendingMultisigTransactionsForExecution(): Promise<void> {
    this.logger.debug('findAndEnqueuePendingMultisigTransactionsForExecution')

    // Read all Safenet-enabled Safe from DB
    const safes = await this.accountPersistence.getAllSafes()

    // For each Safenet-enabled Safe: Find pending multisig transaction on all destination chains
    const txs: { chainId: number; tx: SafeMultisigTransactionResponse }[] = []
    for (const { address, chainId } of safes) {
      const multisigTxs = await this.safeTransactionService.getPendingMultisigTransactions({
        chainId,
        safeAddress: address,
        // We process only one transaction in a batch to avoid race conditions with the txs-service or
        // the sources we use for checks / guarantees
        limit: 1
      })
      if (multisigTxs.count > 0) {
        txs.push({ chainId, tx: multisigTxs.results[0] })
      }
    }
    this.logger.debug(`Found ${txs.length} Pending Safe Transactions`)

    if (txs.length === 0) {
      return
    }

    // For each Pending multisig transactions: execute Transaction through Safenet
    for (const { tx, chainId } of txs) {
      await this.transactionService.addTransactionToExecutionQueue({
        safe: tx.safe as Address,
        chainId,
        safeTxHash: tx.safeTxHash as Hash
      })
    }
  }
}
