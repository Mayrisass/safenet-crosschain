import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  EthereumService,
  QueueManager,
  hashDebit,
  RelayerService,
  SettlementEngineAbi
} from '@safe-global/safenet-nestjs-shared'
import { Job, Queue } from 'bullmq'
import { Address, encodeFunctionData, Hash, Hex } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { ChallengeService } from '../challenge/challenge.service'
import { ChallengeStatus } from '../persistence/entity/safenet-transaction-challenge.entity'
import { SafenetTransactionDebitEntity } from '../persistence/entity/safenet-transaction-debit.entity'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { ExecuteSettlementRequestDTO, InitSettlementRequestDTO } from './dto/initsettlement.dto'
import {
  DebitNotExecutableError,
  InvalidDebitError,
  ProcessorInsufficientNativeTokenBalanceError,
  TransactionNotFulfilledError
} from './settlement.error'

type SettlementEngineConfig = SmartContractConfig & {
  collateral: bigint
  challenge_period: number
  proof_period: number
}

@Injectable()
export class SettlementService implements OnModuleInit {
  private readonly logger = new Logger(SettlementService.name)

  private queueInit!: Queue<InitSettlementRequestDTO, Hash>
  private queueExecute!: Queue<ExecuteSettlementRequestDTO, Hash>
  private readonly chainIds: Array<number>
  private readonly processorSafes: Record<number, Address>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex
  private readonly settlementEngine: Record<number, SettlementEngineConfig>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence,
    @Inject(ChallengeService)
    private readonly challengeService: ChallengeService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService,
    @Inject(QueueManager)
    private readonly queueManager: QueueManager
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    this.settlementEngine = configService.getOrThrow<Record<number, SettlementEngineConfig>>('settlement_engine')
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
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// HANDLERS ////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Handle `SettlementInitiated` event to mark the debit as INITIATED after the settlement tx is successfully initiated
   * @param event The event
   * @throws SettlementNotFoundException
   * @throws InvalidDebitError
   */
  async handleSettlementInitiated({
    chainId,
    settlementHash,
    transactionHash,
    transactionDate
  }: {
    chainId: number
    settlementHash: Hash
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    const debit = await this.settlementPersistence.getBySettlementHash(chainId, settlementHash)
    const debitIndex = debit.index

    const tx = debit.transaction

    if (debit.status !== 'READY') {
      throw new InvalidDebitError(chainId, tx.id, debitIndex)
    }

    // Mark debit as INITIATED
    await this.settlementPersistence.markAsInitiated(debit.id, {
      initTxHash: transactionHash,
      initAt: transactionDate
    })
  }

  /**
   * Handle the SettlementChallenged event
   * @param event The event
   * @throws SettlementNotFoundException
   * @throws InvalidDebitError
   */
  async handleSettlementChallenged({
    chainId,
    settlementHash,
    challenger,
    transactionHash,
    transactionDate
  }: {
    chainId: number
    settlementHash: Hash
    challenger: Address
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    const debit = await this.settlementPersistence.getBySettlementHash(chainId, settlementHash)
    if (!debit.transaction.attestationHash) {
      throw new InvalidDebitError(chainId, debit.transaction.id, debit.index)
    }

    // Mark debit as CHALLENGED
    await this.settlementPersistence.markAsChallenged(debit.id)

    // Store the challenge
    await this.challengeService.storeChallenge({
      debit,
      settlementHash,
      chainId,
      status: ChallengeStatus.PENDING,
      challengedBy: challenger,
      challengedTxHash: transactionHash,
      challengedAt: transactionDate
    })

    // Bridge the attestation
    await this.challengeService.bridgeAttestation({
      chainId,
      attestationHash: debit.transaction.attestationHash
    })
  }

  /**
   * Handle the SettlementProven event
   * and mark the debit as PROVEN when the proof is received
   * @param chainId The chain ID
   * @param settlementHash The settlement hash
   * @throws SettlementNotFoundException
   */
  async handleSettlementProven({ chainId, settlementHash }: { chainId: number; settlementHash: Hash }): Promise<void> {
    this.logger.debug({ msg: 'onSettlementProven', chainId, settlementHash })

    const debit = await this.settlementPersistence.getBySettlementHash(chainId, settlementHash)
    if (!debit.transaction.attestationHash) {
      throw new InvalidDebitError(chainId, debit.transaction.id, debit.index)
    }

    // Mark debit as PROVEN
    await this.settlementPersistence.markAsProven(debit.id)

    // Mark the challenge as INVALID
    await this.challengeService.updateStatus(chainId, settlementHash, ChallengeStatus.INVALID)
  }

  /**
   * Handle the SettlementExecuted event
   * and mark the debit as EXECUTED after the settlement tx is successfully executed
   * @param event The event
   * @throws SettlementNotFoundException
   */
  async handleSettlementExecuted({
    chainId,
    settlementHash,
    transactionHash,
    transactionDate
  }: {
    chainId: number
    settlementHash: Hash
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    const debit = await this.settlementPersistence.getBySettlementHash(chainId, settlementHash)

    // Mark debit as EXECUTED
    await this.settlementPersistence.markAsExecuted(debit.id, {
      executionTxHash: transactionHash,
      executedAt: transactionDate
    })
  }

  /**
   * Handle the SettlementInvalidated event
   * and mark the debit as FAILED when a validator finalizes its challenge
   * @param chainId The chain ID
   * @param settlementHash The settlement hash
   * @throws SettlementNotFoundException
   */
  async handleSettlementInvalidated({
    chainId,
    settlementHash
  }: {
    chainId: number
    settlementHash: Hash
  }): Promise<void> {
    this.logger.debug({ msg: 'onSettlementInvalidated', chainId, settlementHash })

    const debit = await this.settlementPersistence.getBySettlementHash(chainId, settlementHash)
    if (!debit.transaction.attestationHash) {
      throw new InvalidDebitError(chainId, debit.transaction.id, debit.index)
    }

    // Mark debit as FAILED
    await this.settlementPersistence.markAsFailed(debit.id)

    // Mark the challenge as VALID
    await this.challengeService.updateStatus(chainId, settlementHash, ChallengeStatus.VALID)
  }

  //////////////////////////////////////////////////////////////
  //////////// QUEUE PUBLISHERS & CONSUMERS ////////////////////
  //////////////////////////////////////////////////////////////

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
    const debitStruct = {
      amount: debit.amount,
      chainId,
      feeAmount: debit.feeAmount,
      feeBeneficiary: debit.feeBeneficiary,
      index: debit.index,
      safe: debit.transaction.safe,
      token: this.tokens[token][chainId]
    } as const
    const debitRootHash = hashDebit(debitStruct)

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
                attestationTimestamp: BigInt(debit.transaction.fulfilledAt.getTime() / 1000),
                debitIndex: BigInt(debit.index),
                debitRootHash,
                liquidityProvider: debit.transaction.liquidityProvider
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
    const { chainId } = debit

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

    // check debit initAt + challengePeriod <= current time
    const challengePeriod = this.settlementEngine[chainId].challenge_period
    if (debit.initAt.getTime() + challengePeriod * 1000 > Date.now()) {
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
                attestationTimestamp: BigInt(debit.transaction.fulfilledAt.getTime() / 1000),
                debitIndex: BigInt(debit.index),
                debit: {
                  chainId: BigInt(debit.chainId),
                  safe: debit.transaction.safe,
                  token: this.tokens[debit.token][debit.chainId],
                  amount: BigInt(debit.amount),
                  feeBeneficiary: debit.feeBeneficiary,
                  feeAmount: BigInt(debit.feeAmount)
                },
                liquidityProvider: debit.transaction.liquidityProvider
              }
            ]
          })
        }
      ],
      signerKey: this.processorPKey
    })

    return hash
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// UTILS ///////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Get all debits that are READY for settlement
   * @returns List of debits READY
   */
  async findAllReadyDebits(): Promise<SafenetTransactionDebitEntity[]> {
    return this.settlementPersistence.getAllReady()
  }

  /**
   * Get all debits that are PROVEN OR INITIATED and have passed the challenge period
   * @returns List of debits PROVEN OR INITIATED with challenge period passed
   */
  async findAllProvenOrInitiatedDebitsWithChallengePeriodPassed(): Promise<SafenetTransactionDebitEntity[]> {
    const results = await Promise.all(
      this.chainIds.map(async (chainId) => {
        const challengePeriod = this.settlementEngine[chainId].challenge_period
        return this.settlementPersistence.getAllProvenOrInitiatedWithDelayPassed(chainId, challengePeriod)
      })
    )
    return results.flat()
  }
}
