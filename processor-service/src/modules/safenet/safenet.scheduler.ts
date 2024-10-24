import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'
import { SafePersistence } from '../persistence/safe.persistence'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetService } from './safenet.service'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'

@Injectable()
export class SafenetScheduler {
  private readonly logger = new Logger(SafenetScheduler.name)
  private destinationChains: number[]
  private sourceChains: number[]

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
    @Inject(TransactionPersistence)
    private readonly transactionPersistence: TransactionPersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(SafenetService)
    private readonly safenetService: SafenetService,
    @Inject(SafenetMultisigTxParser)
    private readonly safenetMultisigTxParser: SafenetMultisigTxParser
  ) {
    this.destinationChains = configService.getOrThrow<number[]>('chains.destinations')
    this.sourceChains = configService.getOrThrow<number[]>('chains.sources')
  }

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async findAndExecutePendingMultisigTransactions(): Promise<number> {
    this.logger.debug('findAndExecutePendingMultisigTransaction')

    // Read all Safenet-enabled Safe from DB
    const safeAddresses = await this.safePersistence.getUniqueAddresses()

    // For each Safenet-enabled Safe: Find pending multisig transaction on all destination chains
    const txs: { chainId: number; tx: SafeMultisigTransactionResponse }[] = []
    for (const safeAddress of safeAddresses) {
      for (const destinationChain of this.destinationChains) {
        const multisigTxs = await this.safeTransactionService.getPendingMultisigTransactions({
          chainId: destinationChain,
          safeAddress
        })
        txs.push(
          ...multisigTxs
            .sort((tx1, tx2) => (tx1.nonce < tx2.nonce ? -1 : 1))
            .map((tx) => ({ tx, chainId: destinationChain }))
        )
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
        const data = await this.safenetMultisigTxParser.parse({ safe: tx.safe, destChainId: chainId, tx })
        const safenetTx = await this.safenetService.execSafenetTransaction(data, {
          nonceIncrement: executedTransactionsCount
        })
        executedTransactionsCount++
        this.logger.debug('Safenet Transaction:', safenetTx)
      } catch (error) {
        this.logger.error({ message: 'Error executing Safenet Transaction:', tx, chainId, error })
      }
    }

    return executedTransactionsCount
  }

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async settleProcessingSafenetTransactions(): Promise<number> {
    this.logger.debug('settleProcessingSafenetTransactions')

    let txsProcessed = 0
    // Settle on all supported source chains
    for (const srcChainId of this.sourceChains) {
      // Find all PROCESSING safenet txs
      const txs = await this.transactionPersistence.getAllProcessingBySrcChainId(srcChainId)
      this.logger.debug(`Found ${txs.length} PROCESSING Safenet Transactions on chain ${srcChainId}`)

      // Run settlement flow
      await this.safenetService.settleSafenetTransactions(srcChainId, txs)

      txsProcessed += txs.length
    }

    return txsProcessed
  }
}
