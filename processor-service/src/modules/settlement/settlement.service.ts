import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { SettlementStruct } from '@safe-global/safenet-nestjs-shared'
import { Job, Queue } from 'bullmq'
import { Address, encodeFunctionData, Hash, Hex, parseAbi, parseAbiItem } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { Event } from '../../libs/ethereum/ethereum.service'
import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { QueueManager } from '../../libs/queue/queue.manager'
import { SafenetTransactionDebitEntity } from '../persistence/entity/safenet-transaction-debit.entity'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { RelayerService } from '../relayer/relayer.service'
import { InitSettlementRequestDTO } from './dto/initsettlement.dto'
import {
  DebitNotFoundError,
  InvalidDebitError,
  ProcessorInsufficientNativeTokenBalanceError,
  TransactionNotFulfilledError
} from './settlement.error'

export const SettlementEngineAbi = parseAbi([
  'function init(Settlement memory settlement) external payable',
  'event SettlementInit(bytes32 indexed settlementHash, Settlement settlement)',
  ...SettlementStruct
])

@Injectable()
export class SettlementService implements OnModuleInit {
  private readonly logger = new Logger(SettlementService.name)

  private queue!: Queue<InitSettlementRequestDTO, Hash>
  private readonly chainIds: Array<number>
  private readonly processorSafes: Record<number, Address>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex
  private readonly settlementEngine: Record<number, SmartContractConfig & { collateral: bigint }>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence,
    @Inject(TransactionPersistence)
    private readonly transactionPersistence: TransactionPersistence,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService,
    @Inject(QueueManager)
    private readonly queueManager: QueueManager,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    this.settlementEngine =
      configService.getOrThrow<Record<number, SmartContractConfig & { collateral: bigint }>>('settlement_engine')
  }

  async onModuleInit() {
    // Register queue to execute Safenet transactions
    this.queue = await this.queueManager.registerQueue<InitSettlementRequestDTO, Hash>({
      queueName: 'safenet_settlement_init_queue',
      executor: this.initSettlement.bind(this),
      config: {
        worker: {
          concurrency: 1
        }
      }
    })

    // Register event listener for Settlement events
    for (const chainId of this.chainIds) {
      this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_init',
        chainId,
        onEventCallback: this.onSettlementInit.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem([
            ...SettlementStruct,
            'event SettlementInit(bytes32 indexed settlementHash, Settlement settlement)'
          ])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
    }
  }

  /**
   * Get all debits that are READY for settlement
   * @returns List of debits READY
   */
  async findAllReadyDebits(): Promise<SafenetTransactionDebitEntity[]> {
    return this.settlementPersistence.getAllReady()
  }

  /**
   * Add a debit to the settlement queue
   * @param id The ID of the debit
   */
  async addToSettlementQueue(debitId: string): Promise<Job<InitSettlementRequestDTO, Hash>> {
    const job = await this.queue.add('safenet_settlement_init', { debitId })
    return job
  }

  /**
   * Initiate a settlement
   * @param debitId The ID of the debit
   * @returns The hash of the settlement transaction
   * @throws TransactionNotFulfilledError
   * @throws ProcessorInsufficientNativeTokenBalanceError
   */
  async initSettlement({ debitId }: InitSettlementRequestDTO): Promise<Hash> {
    this.logger.debug({
      msg: 'Initiating settlement',
      debitId
    })

    // Load the debit record
    const debit = await this.settlementPersistence.getById(debitId)

    const { chainId, token } = debit
    const { collateral, address: settlementEngineAddress } = this.settlementEngine[chainId]
    const processorSafe = this.processorSafes[chainId]

    // Check if the tx was succesfuly executed
    if (
      debit.transaction.status !== 'EXECUTED' ||
      !debit.transaction.fulfillmentTxHash ||
      !debit.transaction.attestationHash ||
      !debit.transaction.fulfilledAt
    ) {
      throw new TransactionNotFulfilledError(chainId, debit.transaction.id)
    }

    // Check processor ETH balance on chain ID
    const balance = await this.ethereumService.getNativeBalance(chainId, processorSafe)
    if (balance < collateral) {
      throw new ProcessorInsufficientNativeTokenBalanceError(chainId, debit.transaction.id, collateral)
    }

    // Send settlement init tx
    const hash = await this.relayerService.relaySafeTx({
      chainId,
      safeAddress: processorSafe,
      transactions: [
        {
          to: settlementEngineAddress,
          value: collateral.toString(),
          data: encodeFunctionData({
            abi: SettlementEngineAbi,
            functionName: 'init',
            args: [
              {
                attestationHash: debit.transaction.attestationHash,
                attestationTimestamp: BigInt(debit.transaction.fulfilledAt.getTime()),
                debitIndex: BigInt(debit.index),
                debit: {
                  chainId: BigInt(chainId),
                  safe: debit.transaction.safe,
                  token: this.tokens[token][debit.chainId],
                  amount: debit.amount,
                  feeBeneficiary: debit.feeBeneficiary,
                  feeAmount: debit.feeAmount
                }
              }
            ]
          })
        }
      ],
      signerKey: this.processorPKey
    })

    return hash
  }

  /**
   * Handle the SettlementInit event
   * and mark the debit as INITIATED after the settlement tx is successfully initiated
   * @param chainId The chain ID
   * @param event The event
   * @throws TransactionNotFoundException
   * @throws DebitNotFoundError
   * @throws InvalidDebitError
   */
  async onSettlementInit(chainId: number, event: Event<typeof SettlementEngineAbi, 'SettlementInit'>) {
    this.logger.log({ msg: 'onSettlementInit', event, chainId })

    const attestationHash = event.args.settlement.attestationHash
    const debitIndex = Number(event.args.settlement.debitIndex)
    const blockTime = new Date(Number(event.block.timestamp) * 1000)

    const tx = await this.transactionPersistence.getByAttestationHash(attestationHash)
    const debit = tx.debits?.find((debit) => debit.index === debitIndex)

    if (!debit) {
      throw new DebitNotFoundError(chainId, tx.id, debitIndex)
    }

    if (debit.status !== 'READY' || debit.chainId !== chainId) {
      throw new InvalidDebitError(chainId, tx.id, debitIndex)
    }

    // Mark debit as INITIATED
    await this.settlementPersistence.markAsInitiated(debit.id, event.transactionHash, blockTime)
  }
}
