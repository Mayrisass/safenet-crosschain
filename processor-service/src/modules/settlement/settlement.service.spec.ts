import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, randomHex } from '@safe-global/safenet-nestjs-shared'
import { Job } from 'bullmq'
import { Address, Block, Hash, Hex, padHex, zeroAddress } from 'viem'

import { EthereumService, Event } from '../../libs/ethereum/ethereum.service'
import { TestDbModule } from '../../libs/test/test-db.module'
import { TestQueueModule } from '../../libs/test/test-queue-manager.module'
import { SettlementNotFoundException, TransactionNotFoundException } from '../persistence/persistence.error'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { RelayerService } from '../relayer/relayer.service'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import {
  DebitNotExecutableError,
  DebitNotFoundError,
  InvalidDebitError,
  ProcessorInsufficientNativeTokenBalanceError,
  TransactionNotFulfilledError
} from './settlement.error'
import { SettlementModule } from './settlement.module'
import { SettlementEngineAbi, SettlementService } from './settlement.service'

const token = 'USDC'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const ATTESTATION_TIMESTAMP = new Date('2025-01-01T00:00:00Z')
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'
const COLLATERAL = 1000000000000000000n
const SETTLEMENT_INIT_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const SETTLEMENT_INIT_BLOCK_TIME = new Date('2025-01-02T00:00:00Z')
const SETTLEMENT_HASH = '0xeb65ecf67a9958370b90828d7b66425935876775bbd49af96080bfd856fbf800'
const SETTLEMENT_EXEC_TX_HASH = '0x8d322a48e0fadfb901eaaabf2f815382b7fb0542b622ac33a03361e0d161855a'
const SETTLEMENT_EXEC_BLOCK_TIME = new Date('2025-01-04T00:00:00Z')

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
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 0
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 1
    }
  ],
  records: []
}

const makeSettlementInitEvent = (chainId: number, attestationHash: Hash, debitIndex: number, settlementHash: Hash) =>
  ({
    chainId,
    eventName: 'SettlementInit',
    address: zeroAddress, // SettlementEngine address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(SETTLEMENT_INIT_BLOCK_TIME.getTime() / 1000) }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [randomHex(), padHex(attestationHash as Hex, { size: 32 })],
    transactionHash: SETTLEMENT_INIT_TX_HASH,
    transactionIndex: 50,
    args: {
      settlementHash,
      settlement: {
        attestationHash,
        attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime()),
        debitIndex: BigInt(debitIndex),
        debit: {
          chainId: BigInt(CHAINS.CHIADO),
          safe: SAFE_ADDR,
          token: token,
          amount: 1000n,
          feeBeneficiary: zeroAddress,
          feeAmount: 0n
        }
      }
    }
  }) as Event<typeof SettlementEngineAbi, 'SettlementInit'>

const makeSettlementExecutedEvent = (chainId: number, settlementHash: Hash) =>
  ({
    chainId,
    eventName: 'SettlementExecuted',
    address: zeroAddress, // SettlementEngine address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(SETTLEMENT_EXEC_BLOCK_TIME.getTime() / 1000) }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [randomHex(), padHex(settlementHash as Hex, { size: 32 })],
    transactionHash: SETTLEMENT_EXEC_TX_HASH,
    transactionIndex: 50,
    args: {
      settlementHash
    }
  }) as Event<typeof SettlementEngineAbi, 'SettlementExecuted'>

describe('SettlementService', () => {
  let settlementService: SettlementService
  let settlementPersistence: SettlementPersistence
  let transactionPersistence: TransactionPersistence
  let ethereumService: EthereumService
  let relayerService: RelayerService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, TestQueueModule, SettlementModule],
      controllers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    settlementService = app.get<SettlementService>(SettlementService)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    ethereumService = app.get<EthereumService>(EthereumService)
    relayerService = app.get<RelayerService>(RelayerService)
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

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mock getNativeBalance to return enough ETH to cover the collateral
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValueOnce(COLLATERAL)

      // Mock relaySafeTx to return the settlement init tx hash
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_INIT_TX_HASH)

      // Initiate the settlement
      const hash = await settlementService.initSettlement({ debitId: tx.debits![0].id })
      expect(hash).toEqual(SETTLEMENT_INIT_TX_HASH)
    })
  })

  describe('handleSettlementInit', () => {
    it('should throw a TransactionNotFoundException error if the transaction is not found', async () => {
      // Generate event
      const event = makeSettlementInitEvent(CHAINS.CHIADO, ATTESTATION_HASH, 0, SETTLEMENT_HASH)

      // Try to handle the event
      await expect(settlementService.onSettlementInit(event)).rejects.toThrow(TransactionNotFoundException)
    })

    it('should throw a DebitNotFoundError error if the debit is not found', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Generate event
      const debitIndex = 4 // non-existent debit index
      const event = makeSettlementInitEvent(CHAINS.CHIADO, ATTESTATION_HASH, debitIndex, SETTLEMENT_HASH)

      // Try to handle the event
      await expect(settlementService.onSettlementInit(event)).rejects.toThrow(DebitNotFoundError)
    })

    it('should throw an InvalidDebitError error if the debit is not READY', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mark the debit as ALREADY initiated
      await settlementPersistence.markAsInitiated(tx.debits![0].id, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: SETTLEMENT_INIT_BLOCK_TIME,
        settlementHash: SETTLEMENT_HASH
      })

      // Generate event
      const event = makeSettlementInitEvent(CHAINS.CHIADO, ATTESTATION_HASH, 0, SETTLEMENT_HASH)

      // Try to handle the event
      await expect(settlementService.onSettlementInit(event)).rejects.toThrow(InvalidDebitError)
    })

    it('should throw an InvalidDebitError error if the debit is not on the correct chain', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Generate event
      const event = makeSettlementInitEvent(CHAINS.BASE_SEPOLIA, ATTESTATION_HASH, 0, SETTLEMENT_HASH)

      // Try to handle the event
      await expect(settlementService.onSettlementInit(event)).rejects.toThrow(InvalidDebitError)
    })

    it('should mark a debit as INITIATED', async () => {
      // Store the transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Generate event
      const debitIndex = 0
      const event = makeSettlementInitEvent(CHAINS.CHIADO, ATTESTATION_HASH, debitIndex, SETTLEMENT_HASH)

      // Handle the event
      await settlementService.onSettlementInit(event)

      // Check that the debit is INITIATED
      const debit = await settlementPersistence.getById(tx.debits![debitIndex].id)
      expect(debit.status).toEqual('INITIATED')
      expect(debit.initTxHash).toEqual(SETTLEMENT_INIT_TX_HASH)
      expect(debit.initAt).toEqual(SETTLEMENT_INIT_BLOCK_TIME)
      expect(debit.settlementHash).toEqual(SETTLEMENT_HASH)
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
        initAt: new Date(Date.now()), // initAt is now so settlement delay is not met
        settlementHash: SETTLEMENT_HASH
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

      // Mark the debit as INITIATED
      await settlementPersistence.markAsInitiated(debitId, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: new Date(Date.now() - 3600 * 1000), // initAt is 1 hour ago so settlement delay is met
        settlementHash: SETTLEMENT_HASH
      })

      // Execute the debit successfully
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_EXEC_TX_HASH)
      const hash = await settlementService.executeSettlement({ debitId })
      expect(hash).toEqual(SETTLEMENT_EXEC_TX_HASH)
    })
  })

  describe('handleSettlementExecuted', () => {
    it('should throw a SettlementNotFoundException error if the settlement is not found', async () => {
      const event = makeSettlementExecutedEvent(CHAINS.CHIADO, SETTLEMENT_HASH)
      await expect(settlementService.onSettlementExecuted(event)).rejects.toThrow(SettlementNotFoundException)
    })

    it('should mark a debit as EXECUTED', async () => {
      // Create a transaction with a debit
      const tx = await transactionPersistence.store(DTO)
      const debitId = tx.debits![0].id

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mark the debit as INITIATED
      await settlementPersistence.markAsInitiated(debitId, {
        initTxHash: SETTLEMENT_INIT_TX_HASH,
        initAt: new Date(Date.now() - 3600 * 1000), // initAt is 1 hour ago so settlement delay is met
        settlementHash: SETTLEMENT_HASH
      })

      // Generate event
      const event = makeSettlementExecutedEvent(CHAINS.CHIADO, SETTLEMENT_HASH)

      // Handle the event
      await settlementService.onSettlementExecuted(event)

      // Check that the debit is EXECUTED
      const debit = await settlementPersistence.getById(debitId)
      expect(debit.status).toEqual('EXECUTED')
      expect(debit.executionTxHash).toEqual(SETTLEMENT_EXEC_TX_HASH)
      expect(debit.executedAt).toEqual(SETTLEMENT_EXEC_BLOCK_TIME)
    })
  })
})
