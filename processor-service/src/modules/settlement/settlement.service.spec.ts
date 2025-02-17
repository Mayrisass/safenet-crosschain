import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  EthereumService,
  generateAccount,
  hashSettlement,
  randomHex,
  RelayerService
} from '@safe-global/safenet-nestjs-shared'
import { Job } from 'bullmq'
import { Address } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { ChallengeService } from '../challenge/challenge.service'
import { ChallengeStatus } from '../persistence/entity/safenet-transaction-challenge.entity'
import { SettlementNotFoundException } from '../persistence/persistence.error'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import {
  DebitNotExecutableError,
  InvalidDebitError,
  ProcessorInsufficientNativeTokenBalanceError,
  TransactionNotFulfilledError
} from './settlement.error'
import { SettlementEventsListener } from './settlement.events-listener'
import { SettlementModule } from './settlement.module'
import { SettlementService } from './settlement.service'
import {
  makeSettlementInitEvent,
  makeSettlementExecutedEvent,
  makeSettlementChallengedEvent,
  makeSettlementProvenEvent,
  makeSettlementInvalidatedEvent
} from './settlement.test.utils'

const token = 'USDC'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const ATTESTATION_TIMESTAMP = new Date('2025-01-01T00:00:00Z')
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'
const COLLATERAL = 1000000000000000000n
const SETTLEMENT_INIT_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const SETTLEMENT_INIT_BLOCK_TIME = new Date('2025-01-02T00:00:00Z')
const SETTLEMENT_EXEC_TX_HASH = '0x8d322a48e0fadfb901eaaabf2f815382b7fb0542b622ac33a03361e0d161855a'
const SETTLEMENT_EXEC_BLOCK_TIME = new Date('2025-01-04T00:00:00Z')
const SETTLEMENT_CHALLENGE_TX_HASH = '0xe95b98838d438a60cbaa1633732e6057ad22a4665e930dce7e5a05200df0b812'
const SETTLEMENT_CHALLENGE_BLOCK_TIME = new Date('2025-01-03T00:00:00Z')

const SETTLEMENT_ENGINE_ADDRESS = '0x850c9cec493a46aaefbe36a8c2db6729d8c99a30'

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: PROCESSOR_ADDR,
  fulfillmentTxHash: '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450',
  safeTx: {
    safe: SAFE_ADDR,
    chainId: CHAINS.BASE_SEPOLIA,
    safeTxHash: SAFE_TX_HASH,
    to: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
    value: 0n,
    data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
    operation: '0',
    safeTxGas: 0n,
    baseGas: 0n,
    gasPrice: 0n,
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    signatures:
      '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f'
  },
  spends: [
    {
      token,
      amount: 10000n
    }
  ],
  debits: [
    {
      chainId: CHAINS.CHIADO,
      amount: 4950n,
      token,
      feeBeneficiary: PROCESSOR_ADDR,
      feeAmount: 0n,
      index: 0,
      safe: SAFE_ADDR
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n,
      token,
      feeBeneficiary: PROCESSOR_ADDR,
      feeAmount: 0n,
      index: 1,
      safe: SAFE_ADDR
    }
  ],
  records: []
}

describe('SettlementService', () => {
  let settlementService: SettlementService
  let settlementEventsListener: SettlementEventsListener
  let settlementPersistence: SettlementPersistence
  let transactionPersistence: TransactionPersistence
  let challengeService: ChallengeService
  let ethereumService: EthereumService
  let relayerService: RelayerService
  let app: INestApplication
  let configService: ConfigService
  let tokens: Record<string, Record<number, Address>>

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, SettlementModule],
      controllers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    settlementService = app.get<SettlementService>(SettlementService)
    settlementEventsListener = app.get<SettlementEventsListener>(SettlementEventsListener)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    challengeService = app.get<ChallengeService>(ChallengeService)
    ethereumService = app.get<EthereumService>(EthereumService)
    relayerService = app.get<RelayerService>(RelayerService)
    configService = app.get<ConfigService>(ConfigService)
    tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('findAllReadyDebits', () => {
    it('should return all debits that are READY for settlement', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Check that no debits are ready
      const debits0 = await settlementService.findAllReadyDebits()
      expect(debits0).toHaveLength(0)

      // Mark the debits as ready
      await settlementPersistence.markAsReady(tx.id)

      // Check that all debits are ready
      const debits1 = await settlementService.findAllReadyDebits()
      expect(debits1).toHaveLength(2)
    })
  })

  describe('addToInitQueue', () => {
    it('should add a debit to the settlement queue', async () => {
      const debitId = 'ac8243ee-92cf-4681-8188-9b59a79c0d27'
      const job = await settlementService.addToInitQueue(debitId)
      expect(job).toEqual(expect.any(Job))
      expect(job.data).toEqual({ debitId })
    })
  })

  describe('addToExecuteQueue', () => {
    it('should add a debit to the settlement queue', async () => {
      const debitId = 'ac8243ee-92cf-4681-8188-9b59a79c0d27'
      const job = await settlementService.addToExecuteQueue(debitId)
      expect(job).toEqual(expect.any(Job))
      expect(job.data).toEqual({ debitId })
    })
  })

  describe('initSettlement', () => {
    it('should throw a SettlementNotFoundException error if the debit is not found', async () => {
      const debitId = 'ac8243ee-92cf-4681-8188-9b59a79c0d27'
      await expect(settlementService.initSettlement({ debitId })).rejects.toThrow(SettlementNotFoundException)
    })

    it('should throw a TransactionNotFulfilledError error if the transaction is not fulfilled', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)

      // Check that the debit is not fulfilled
      const debitId = tx.debits![0].id
      await expect(settlementService.initSettlement({ debitId })).rejects.toThrow(TransactionNotFulfilledError)
    })

    it('should throw a ProcessorInsufficientNativeTokenBalanceError error if the processor does not have enough native token balance', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mock getNativeBalance to return 0
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValueOnce(0n)

      // Check that the debit is not fulfilled
      const debitId = tx.debits![0].id
      await expect(settlementService.initSettlement({ debitId })).rejects.toThrow(
        ProcessorInsufficientNativeTokenBalanceError
      )
    })

    it('should initiate a settlement', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)

      const debit = tx.debits![0]

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mock getNativeBalance to return enough ETH to cover the collateral
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValueOnce(COLLATERAL)

      // Mock relaySafeTx to return the settlement init tx hash
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_INIT_TX_HASH)

      // Initiate the settlement
      const hash = await settlementService.initSettlement({ debitId: debit.id })
      expect(hash).toEqual(SETTLEMENT_INIT_TX_HASH)
    })
  })

  describe('handleSettlementInit', () => {
    it('should throw a TransactionNotFoundException error if the transaction is not found', async () => {
      // Generate event
      const event = makeSettlementInitEvent({
        chainId: CHAINS.CHIADO,
        settlementHash: randomHex({ size: 32 })
      })

      // Try to handle the event
      await expect(settlementEventsListener.onSettlementInit(event)).rejects.toThrow(SettlementNotFoundException)
    })

    it('should throw an InvalidDebitError error if the debit is not READY', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      const debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Mark the debit as ALREADY initiated
      await settlementPersistence.markAsInitiated(debit.id, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: SETTLEMENT_INIT_BLOCK_TIME
      })

      // Generate event
      const event = makeSettlementInitEvent({
        chainId: CHAINS.CHIADO,
        settlementHash
      })

      // Try to handle the event
      await expect(settlementEventsListener.onSettlementInit(event)).rejects.toThrow(InvalidDebitError)
    })

    it('should throw an SettlementNotFoundException error if the debit is not on the correct chain', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      const debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Generate event
      const event = makeSettlementInitEvent({
        chainId: CHAINS.OP_SEPOLIA,
        settlementHash
      })

      // Try to handle the event
      await expect(settlementEventsListener.onSettlementInit(event)).rejects.toThrow(SettlementNotFoundException)
    })

    it('should mark a debit as INITIATED', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      let debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Generate event
      const event = makeSettlementInitEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        transactionHash: SETTLEMENT_INIT_TX_HASH,
        transactionDate: SETTLEMENT_INIT_BLOCK_TIME
      })

      // Handle the event
      await settlementEventsListener.onSettlementInit(event)

      // Check that the debit is INITIATED
      debit = await settlementPersistence.getById(debit.id)
      expect(debit.status).toEqual('INITIATED')
      expect(debit.initTxHash).toEqual(SETTLEMENT_INIT_TX_HASH)
      expect(debit.initAt).toEqual(SETTLEMENT_INIT_BLOCK_TIME)
      expect(debit.settlementHash).toEqual(settlementHash)
    })
  })

  describe('handleSettlementChallenged', () => {
    it('should throw a SettlementNotFoundException error if the settlement is not found', async () => {
      const event = makeSettlementChallengedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash: randomHex({ size: 32 })
      })
      await expect(settlementEventsListener.onSettlementChallenged(event)).rejects.toThrow(SettlementNotFoundException)
    })

    it('should successfully record a challenge and mark the debit as CHALLENGED', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      let debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Generate SettlementInitiated event
      const settlementInitiatedEvent = makeSettlementInitEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        transactionHash: SETTLEMENT_INIT_TX_HASH,
        transactionDate: SETTLEMENT_INIT_BLOCK_TIME
      })

      // Handle the SettlementInitiated event
      await settlementEventsListener.onSettlementInit(settlementInitiatedEvent)

      // Mock the challenge service to bridge the attestation
      jest.spyOn(challengeService, 'bridgeAttestation').mockResolvedValueOnce(randomHex())

      // Generate SettlementChallenged event
      const challenger = generateAccount().address
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        challenger,
        transactionHash: SETTLEMENT_CHALLENGE_TX_HASH,
        transactionDate: SETTLEMENT_CHALLENGE_BLOCK_TIME
      })

      // Handle the SettlementChallenged event
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Check that the debit is CHALLENGED
      debit = await settlementPersistence.getById(debitId)
      expect(debit.status).toEqual('CHALLENGED')
      expect(debit.challenge).toMatchObject({
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash,
        challengedBy: challenger,
        challengedTxHash: SETTLEMENT_CHALLENGE_TX_HASH,
        challengedAt: SETTLEMENT_CHALLENGE_BLOCK_TIME
      })
    })
  })

  describe('handleSettlementProven', () => {
    it('should throw a SettlementNotFoundException error if the settlement is not found', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      let debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Generate SettlementInitiated event
      const settlementInitiatedEvent = makeSettlementInitEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        transactionHash: SETTLEMENT_INIT_TX_HASH,
        transactionDate: SETTLEMENT_INIT_BLOCK_TIME
      })

      // Handle the SettlementInitiated event
      await settlementEventsListener.onSettlementInit(settlementInitiatedEvent)

      // Mock the challenge service to bridge the attestation
      jest.spyOn(challengeService, 'bridgeAttestation').mockResolvedValueOnce(randomHex())

      // Generate SettlementChallenged event
      const challenger = generateAccount().address
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        challenger,
        transactionHash: SETTLEMENT_CHALLENGE_TX_HASH,
        transactionDate: SETTLEMENT_CHALLENGE_BLOCK_TIME
      })

      // Handle the SettlementChallenged event
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Generate SettlementProven event
      const settlementProvenEvent = makeSettlementProvenEvent({
        chainId: CHAINS.CHIADO,
        settlementHash
      })

      await settlementEventsListener.onSettlementProven(settlementProvenEvent)

      // Assert the challenge and debit
      debit = await settlementPersistence.getById(debitId)
      expect(debit.status).toEqual('PROVEN')
      expect(debit.challenge?.status).toEqual(ChallengeStatus.INVALID)
    })
  })

  describe('executeSettlement', () => {
    it('should throw a SettlementNotFoundException error if the settlement is not found', async () => {
      const debitId = 'ac8243ee-92cf-4681-8188-9b59a79c0d27'
      await expect(settlementService.executeSettlement({ debitId })).rejects.toThrow(SettlementNotFoundException)
    })

    it('should throw a InvalidDebitError error if the debit was not INITIATED', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Check that the debit is invalid (not INITIATED)
      await expect(settlementService.executeSettlement({ debitId })).rejects.toThrow(InvalidDebitError)
    })

    it('should throw a DebitNotExecutableError error if the debit is not executable', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mark the debit as INITIATED
      await settlementPersistence.markAsInitiated(debitId, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: new Date(Date.now()) // initAt is now so challenge period is not met
      })

      // Check that the debit is not executable
      await expect(settlementService.executeSettlement({ debitId })).rejects.toThrow(DebitNotExecutableError)
    })

    it('should execute a debit', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      const debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Mark the debit as INITIATED
      await settlementPersistence.markAsInitiated(debitId, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: new Date(Date.now() - 3600 * 1000) // initAt is 1 hour ago so settlement delay is met
      })

      // Execute the debit successfully
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_EXEC_TX_HASH)
      const hash = await settlementService.executeSettlement({ debitId })
      expect(hash).toEqual(SETTLEMENT_EXEC_TX_HASH)
    })
  })

  describe('handleSettlementExecuted', () => {
    it('should throw a SettlementNotFoundException error if the settlement is not found', async () => {
      const event = makeSettlementExecutedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash: randomHex({ size: 32 })
      })
      await expect(settlementEventsListener.onSettlementExecuted(event)).rejects.toThrow(SettlementNotFoundException)
    })

    it('should mark a debit as EXECUTED', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      let debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Mark the debit as INITIATED
      await settlementPersistence.markAsInitiated(debitId, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: new Date(Date.now() - 3600 * 1000) // initAt is 1 hour ago so settlement delay is met
      })

      // Generate event
      const event = makeSettlementExecutedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        transactionHash: SETTLEMENT_EXEC_TX_HASH,
        transactionDate: SETTLEMENT_EXEC_BLOCK_TIME
      })

      // Handle the event
      await settlementEventsListener.onSettlementExecuted(event)

      // Check that the debit is EXECUTED
      debit = await settlementPersistence.getById(debitId)
      expect(debit.status).toEqual('EXECUTED')
      expect(debit.executionTxHash).toEqual(SETTLEMENT_EXEC_TX_HASH)
      expect(debit.executedAt).toEqual(SETTLEMENT_EXEC_BLOCK_TIME)
    })
  })

  describe('handleSettlementInvalidated', () => {
    it('should throw a SettlementNotFoundException error if the settlement is not found', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Pre-compute hash and store it
      let debit = tx.debits![0]
      const settlementHash = hashSettlement({
        chainId: debit.chainId,
        settlement: {
          attestationHash: ATTESTATION_HASH,
          attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime() / 1000),
          debitIndex: 0n,
          debit: {
            amount: debit.amount,
            chainId: debit.chainId,
            feeAmount: debit.feeAmount,
            feeBeneficiary: debit.feeBeneficiary,
            index: debit.index,
            safe: tx.safe,
            token: tokens[debit.token][debit.chainId]
          },
          liquidityProvider: tx.liquidityProvider
        },
        settlementEngineAddress: SETTLEMENT_ENGINE_ADDRESS
      })

      await settlementPersistence.addSettlementHash(debit.id, settlementHash)

      // Generate SettlementInitiated event
      const settlementInitiatedEvent = makeSettlementInitEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        transactionHash: SETTLEMENT_INIT_TX_HASH,
        transactionDate: SETTLEMENT_INIT_BLOCK_TIME
      })

      // Handle the SettlementInitiated event
      await settlementEventsListener.onSettlementInit(settlementInitiatedEvent)

      // Mock the challenge service to bridge the attestation
      jest.spyOn(challengeService, 'bridgeAttestation').mockResolvedValueOnce(randomHex())

      // Generate SettlementChallenged event
      const challenger = generateAccount().address
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash,
        challenger,
        transactionHash: SETTLEMENT_CHALLENGE_TX_HASH,
        transactionDate: SETTLEMENT_CHALLENGE_BLOCK_TIME
      })

      // Handle the SettlementChallenged event
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Generate SettlementProven event
      const settlementInvalidatedEvent = makeSettlementInvalidatedEvent({
        chainId: CHAINS.CHIADO,
        settlementHash
      })

      await settlementEventsListener.onSettlementInvalidated(settlementInvalidatedEvent)

      // Assert the challenge and debit
      debit = await settlementPersistence.getById(debitId)
      expect(debit.status).toEqual('FAILED')
      expect(debit.challenge?.status).toEqual(ChallengeStatus.VALID)
    })
  })
})
