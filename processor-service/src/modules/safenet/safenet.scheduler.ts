import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'
import { SafePersistence } from '../persistence/safe.persistence'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetService } from './safenet.service'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { SettlementPersistence } from '../persistence/settlement.persistence'

@Injectable()
export class SafenetScheduler {
  private readonly logger = new Logger(SafenetScheduler.name)
  private chainIds: Array<number>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(SafenetService)
    private readonly safenetService: SafenetService,
    @Inject(SafenetMultisigTxParser)
    private readonly safenetMultisigTxParser: SafenetMultisigTxParser
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
  }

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
        const data = await this.safenetMultisigTxParser.parse({ safe: tx.safe, chainId, tx })
        const safenetTx = await this.safenetService.execSafenetTransaction(data, {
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

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async settleProcessingSafenetSettlements(): Promise<number> {
    this.logger.debug('settleProcessingSafenetSettlements')

    let settlementsProcessed = 0
    // Settle on all supported source chains
    for (const chainId of this.chainIds) {
      // Find all PROCESSING settlements
      const settlements = await this.settlementPersistence.getAllProcessingByChainId(chainId)
      this.logger.debug(`Found ${settlements.length} PROCESSING Settlements on chain ${chainId}`)

      // Run settlement flow
      await this.safenetService.executeSettlements(chainId, settlements)

      settlementsProcessed += settlements.length
    }

    return settlementsProcessed
  }
}
