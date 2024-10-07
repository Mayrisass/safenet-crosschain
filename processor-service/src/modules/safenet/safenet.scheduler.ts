import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'
import { SafePersistence } from '../persistence/safe.persistence'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetService } from './safenet.service'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { Address, Hash, Hex } from 'viem'
import { TransactionPersistence } from '../persistence/transaction.persistence'

@Injectable()
export class SafenetScheduler {
  private readonly logger = new Logger(SafenetScheduler.name)

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
    @Inject(TransactionPersistence)
    private readonly transactionPersistence: TransactionPersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(SafenetService)
    private readonly safenetService: SafenetService
  ) {}

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async findAndExecutePendingMultisigTransactions(): Promise<number> {
    this.logger.debug('findAndExecutePendingMultisigTransaction')

    const sourceChain = this.configService.getOrThrow<number[]>('chains.sources')!.at(0)! // single source chain
    const destinationChains = this.configService.getOrThrow<number[]>('chains.destinations')

    // Read all Safenet-enabled Safe from DB
    const safes = await this.safePersistence.getByChainId(sourceChain)

    // For each Safenet-enabled Safe: Find pending multisig transaction on all destination chains
    const txs: SafeMultisigTransactionResponse[] = []
    for (const safe of safes) {
      txs.push(
        ...(await this.safeTransactionService.getPendingMultisigTransactions({
          chainId: destinationChains![0], // TODO: single destination chains
          safeAddress: safe.safe
        }))
      )
    }
    this.logger.debug(`Found ${txs.length} Pending Safe Transactions`)

    if (txs.length === 0) {
      return 0
    }

    // For each Pending multisig transactions: execute Transaction through Safenet
    for (const tx of txs) {
      // TODO: Check if not already executed (race condition with the txs-service)

      // TODO: Find a better way to map objects (with zod?)
      const safenetTx = await this.safenetService.execSafenetTransaction({
        safe: tx.safe,
        srcChainId: sourceChain,
        destChainId: destinationChains![0],
        safeTxHash: tx.safeTxHash as Hash,
        to: tx.to as Address,
        value: BigInt(tx.value),
        data: tx.data as Hex,
        operation: tx.operation === 0 ? '0' : '1',
        safeTxGas: BigInt(tx.safeTxGas),
        baseGas: BigInt(tx.baseGas),
        gasPrice: BigInt(tx.gasPrice),
        gasToken: tx.gasToken as Address,
        refundReceiver: tx.refundReceiver as Address,
        signatures: tx.confirmations && tx.confirmations?.length > 0 ? (tx.confirmations[0].signature as Hex) : '0x',
        fundsReqToken: 'USDC',
        // TODO: We should deduct the amount already available on the destination chain
        fundsReqAmount: tx.dataDecoded ? tx.dataDecoded['parameters'][1].value : 0
      })
      this.logger.debug('Safenet Transaction:', safenetTx)
    }

    return txs.length
  }

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async settleProcessingSafenetTransactions(): Promise<number> {
    this.logger.debug('settleProcessingSafenetTransactions')

    // Find all PROCESSING safenet txs
    const txs = await this.transactionPersistence.getAllProcessing()
    this.logger.debug(`Found ${txs.length} PROCESSING Safenet Transactions`)

    if (txs.length === 0) {
      return 0
    }

    // Run settlement flow
    await this.safenetService.settleSafenetTransactions(txs)

    return txs.length
  }
}
