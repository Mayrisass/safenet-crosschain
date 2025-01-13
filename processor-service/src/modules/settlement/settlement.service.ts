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
import { ExecuteSettlementRequestDTO, InitSettlementRequestDTO } from './dto/initsettlement.dto'
import {
  DebitNotFoundError,
  DebitNotExecutableError,
  InvalidDebitError,
  ProcessorInsufficientNativeTokenBalanceError,
  TransactionNotFulfilledError
} from './settlement.error'

export const SettlementEngineAbi = parseAbi([
  'function init(Settlement memory settlement) external payable',
  'function execute(Settlement memory settlement) external',
  'event SettlementInit(bytes32 indexed settlementHash, Settlement settlement)',
  'event SettlementExecuted(bytes32 indexed settlementHash)',
  ...SettlementStruct
])

@Injectable()
export class SettlementService implements OnModuleInit {
  private readonly logger = new Logger(SettlementService.name)

  private queueInit!: Queue<InitSettlementRequestDTO, Hash>
  private queueExecute!: Queue<ExecuteSettlementRequestDTO, Hash>
  private readonly chainIds: Array<number>
  private readonly processorSafes: Record<number, Address>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex
  private readonly settlementEngine: Record<number, SmartContractConfig & { collateral: bigint; delay: number }>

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
      configService.getOrThrow<Record<number, SmartContractConfig & { collateral: bigint; delay: number }>>(
        'settlement_engine'
      )
  }

  async onModuleInit() {
    // Register queue to execute Safenet transactions
    this.queueInit = await this.queueManager.registerQueue<InitSettlementRequestDTO, Hash>({
      queueName: 'safenet_settlement_init_queue',
      executor: this.initSettlement.bind(this),
      config: {
        worker: {
          concurrency: 1
        }
      }
    })
    this.queueExecute = await this.queueManager.registerQueue<ExecuteSettlementRequestDTO, Hash>({
      queueName: 'safenet_settlement_execute_queue',
      executor: this.executeSettlement.bind(this),
      config: {
        worker: {
          concurrency: 1
        }
      }
    })

    // Register event listeners for Settlement events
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
      this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_executed',
        chainId,
        onEventCallback: this.onSettlementExecuted.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem(['event SettlementExecuted(bytes32 indexed settlementHash)'])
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
   * Get all debits that are INITIATED and have passed the delay
   * @returns List of debits INITIATED with delay passed
   */
  async findAllInitiatedDebitsWithDelayPassed(): Promise<SafenetTransactionDebitEntity[]> {
    const results = await Promise.all(
      this.chainIds.map(async (chainId) => {
        const delay = this.settlementEngine[chainId].delay
        return this.settlementPersistence.getAllInitiatedWithDelayPassed(chainId, delay)
      })
    )
    return results.flat()
  }

  /**
   * Add a debit to the settlement queue
   * @param debitId The ID of the debit
   */
  async addToInitQueue(debitId: string): Promise<Job<InitSettlementRequestDTO, Hash>> {
    return this.queueInit.add('safenet_settlement_init', { debitId })
  }

  /**
   * Add a debit to the execute queue
   * @param debitId The ID of the debit
   */
  async addToExecuteQueue(debitId: string): Promise<Job<ExecuteSettlementRequestDTO, Hash>> {
    return this.queueExecute.add('safenet_settlement_execute', { debitId })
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
   * @param event The event
   * @throws TransactionNotFoundException
   * @throws DebitNotFoundError
   * @throws InvalidDebitError
   */
  async onSettlementInit(event: Event<typeof SettlementEngineAbi, 'SettlementInit'>) {
    this.logger.log({ msg: 'onSettlementInit', event })

    const chainId = event.chainId
    const attestationHash = event.args.settlement.attestationHash
    const settlementHash = event.args.settlementHash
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
    await this.settlementPersistence.markAsInitiated(debit.id, {
      initTxHash: event.transactionHash,
      initAt: blockTime,
      settlementHash
    })
  }

  /**
   * Execute a settlement
   * after a settlement has been initiated and the delay has passed without being challenged
   * @param debitId The ID of the debit
   * @returns The hash of the settlement transaction
   * @throws SettlementNotFoundException
   * @throws TransactionNotFulfilledError
   * @throws DebitNotInitiatedError
   * @throws DebitNotReadyForExecutionError
   */
  async executeSettlement({ debitId }: ExecuteSettlementRequestDTO): Promise<Hash> {
    this.logger.debug({
      msg: 'Executing settlement',
      debitId
    })

    // Load the debit record
    const debit = await this.settlementPersistence.getById(debitId)
    const { chainId, token } = debit

    // Check if the tx was succesfuly executed
    if (
      debit.transaction.status !== 'EXECUTED' ||
      !debit.transaction.attestationHash ||
      !debit.transaction.fulfilledAt
    ) {
      throw new TransactionNotFulfilledError(chainId, debit.transaction.id)
    }

    // Check if the debit is INITIATED
    if (debit.status !== 'INITIATED' || !debit.initAt) {
      throw new InvalidDebitError(chainId, debit.transaction.id, debit.index)
    }

    // check debit initAt + delay <= current time
    const settlementDelay = this.settlementEngine[chainId].delay
    if (debit.initAt.getTime() + settlementDelay * 1000 > Date.now()) {
      throw new DebitNotExecutableError(chainId, debit.id)
    }

    // Send settlement exec tx
    const hash = await this.relayerService.relaySafeTx({
      chainId,
      safeAddress: this.processorSafes[chainId],
      transactions: [
        {
          to: this.settlementEngine[chainId].address,
          value: '0',
          data: encodeFunctionData({
            abi: SettlementEngineAbi,
            functionName: 'execute',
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
   * Handle the SettlementExecuted event
   * and mark the debit as EXECUTED after the settlement tx is successfully executed
   * @param event The event
   * @throws SettlementNotFoundException
   */
  async onSettlementExecuted(event: Event<typeof SettlementEngineAbi, 'SettlementExecuted'>) {
    this.logger.log({ msg: 'onSettlementExecuted', event })

    const settlementHash = event.args.settlementHash
    const debit = await this.settlementPersistence.getBySettlementHash(settlementHash)

    // Mark debit as EXECUTED
    await this.settlementPersistence.markAsExecuted(debit.id, {
      executionTxHash: event.transactionHash,
      executedAt: new Date(Number(event.block.timestamp) * 1000)
    })
  }
}
