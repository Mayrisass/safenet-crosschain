import { Inject, Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'
import { SafePersistence } from '../persistence/safe.persistence'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { TransactionService } from './transaction.service'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'

@Injectable()
export class TransactionScheduler {
  private readonly logger = new Logger(TransactionScheduler.name)

  constructor(
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(TransactionService)
    private readonly transactionService: TransactionService,
    @Inject(TransactionMultisigTxParser)
    private readonly transactionMultisigTxParser: TransactionMultisigTxParser
  ) {}

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async findAndExecutePendingMultisigTransactions(): Promise<number> {
    this.logger.debug('findAndExecutePendingMultisigTransaction')

    // Read all Safenet-enabled Safe from DB
    const safes = await this.safePersistence.getAll()

    // For each Safenet-enabled Safe: Find pending multisig transaction on all destination chains
    const txs: { chainId: number; tx: SafeMultisigTransactionResponse }[] = []
    for (const { safe, chainId } of safes) {
      const multisigTxs = await this.safeTransactionService.getPendingMultisigTransactions({
        chainId,
        safeAddress: safe,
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
      return 0
    }

    // For each Pending multisig transactions: execute Transaction through Safenet
    let executedTransactionsCount = 0
    for (const { tx, chainId } of txs) {
      try {
        // TODO: Check if not already executed (race condition with the txs-service)
        const data = await this.transactionMultisigTxParser.parse({ safe: tx.safe, chainId, tx })
        const safenetTx = await this.transactionService.execSafenetTransaction(data, {
          nonceIncrement: executedTransactionsCount
        })
        executedTransactionsCount++
        this.logger.debug('Safenet Transaction:', safenetTx)
      } catch (error: unknown) {
        if (error instanceof Error) {
          this.logger.error({ message: 'Error executing Safenet Transaction:', tx, chainId, error: error.message })
        } else {
          this.logger.error({ message: 'Error executing Safenet Transaction:', tx, chainId, error })
        }
      }
    }

    return executedTransactionsCount
  }
}
