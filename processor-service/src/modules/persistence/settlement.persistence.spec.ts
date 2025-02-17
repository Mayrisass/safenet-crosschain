import { Test, TestingModule } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { Address, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { SettlementNotFoundException } from './persistence.error'
import { SettlementPersistence } from './settlement.persistence'
import { TransactionPersistence } from './transaction.persistence'

const token = 'USDC'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: PROCESSOR_ADDR,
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
      index: 0,
      safe: SAFE_ADDR
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 1,
      safe: SAFE_ADDR
    }
  ],
  records: []
}

describe('SettlementPersistence', () => {
  let transactionPersistence: TransactionPersistence
  let settlementPersistence: SettlementPersistence
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [TestModules, TypeOrmModule.forFeature([SafenetTransactionDebitEntity, SafenetTransactionEntity])],
      controllers: [],
      providers: [TransactionPersistence, SettlementPersistence]
    }).compile()

    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('getById', () => {
    it('should throw a SettlementNotFoundException', async () => {
      await expect(settlementPersistence.getById('64191ab7-ec81-43af-5afe-000000000000')).rejects.toThrow(
        SettlementNotFoundException
      )
    })

    it('should return a debit and associated transaction', async () => {
      const tx = await transactionPersistence.store(DTO)
      const debit = await settlementPersistence.getById(tx.debits![0].id)
      expect(debit).toBeDefined()
      expect(debit.transaction).toBeDefined()
    })
  })

  describe('getBySettlementHash', () => {
    it('should throw a SettlementNotFoundException', async () => {
      await expect(
        settlementPersistence.getBySettlementHash(
          CHAINS.SEPOLIA,
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
      ).rejects.toThrow(SettlementNotFoundException)
    })

    it('should return a debit and associated transaction', async () => {
      const settlementHash = '0x0000000000000000000000000000000000000000000000000000000000000001'
      const tx = await transactionPersistence.store(DTO)

      await settlementPersistence.addSettlementHash(tx.debits![0].id, settlementHash)

      const debit = await settlementPersistence.getBySettlementHash(CHAINS.CHIADO, settlementHash)
      expect(debit).toBeDefined()
      expect(debit.transaction).toBeDefined()
    })
  })

  describe('getAllReady', () => {
    it('should return all ready debits', async () => {
      const tx = await transactionPersistence.store(DTO)
      await settlementPersistence.markAsReady(tx.id)
      const debits = await settlementPersistence.getAllReady()
      expect(debits.length).toBe(2)
    })
  })

  describe('getAllProvenOrInitiatedWithDelayPassed', () => {
    it('should return all proven debits without delay', async () => {
      const tx = await transactionPersistence.store(DTO)

      await settlementPersistence.markAsProven(tx.debits![0].id)

      const debits = await settlementPersistence.getAllProvenOrInitiatedWithDelayPassed(CHAINS.CHIADO, 10)
      expect(debits.length).toBe(1)
      expect(debits[0].id).toBe(tx.debits![0].id)
    })

    it('should return all initiated debits with delay passed', async () => {
      const tx = await transactionPersistence.store(DTO)
      const delay = 10 // sec

      await settlementPersistence.addSettlementHash(
        tx.debits![0].id,
        '0x0000000000000000000000000000000000000000000000000000000000000000'
      )
      // Initiate the debit 0 (delay passed)
      await settlementPersistence.markAsInitiated(tx.debits![0].id, {
        initTxHash: '0x123',
        initAt: new Date(Date.now() - delay * 1000)
      })

      // Initiate the debit 1 (delay not passed)
      await settlementPersistence.addSettlementHash(
        tx.debits![1].id,
        '0x0000000000000000000000000000000000000000000000000000000000000001'
      )
      await settlementPersistence.markAsInitiated(tx.debits![1].id, {
        initTxHash: '0x123',
        initAt: new Date(Date.now())
      })

      const debits1 = await settlementPersistence.getAllProvenOrInitiatedWithDelayPassed(CHAINS.CHIADO, delay)
      expect(debits1.length).toBe(1)
      expect(debits1[0].id).toBe(tx.debits![0].id)

      const debits2 = await settlementPersistence.getAllProvenOrInitiatedWithDelayPassed(CHAINS.OP_SEPOLIA, delay)
      expect(debits2.length).toBe(0)
    })
  })

  describe('getProcessingBySafeAndToken', () => {
    it('should find all processing settlements for a safe and token (4/4)', async () => {
      await transactionPersistence.store(DTO)
      const debits = await settlementPersistence.getProcessingBySafeAndToken(SAFE_ADDR, 'USDC')
      expect(debits.length).toBe(2)
    })
  })

  describe('markAsReady', () => {
    it('should mark all debits of a transaction as READY', async () => {
      const tx = await transactionPersistence.store(DTO)
      const affected = await settlementPersistence.markAsReady(tx.id)
      expect(affected).toBe(2)

      const updatedTx = await transactionPersistence.getById(tx.id)
      expect(updatedTx.debits?.every((d) => d.status === 'READY')).toBe(true)
    })
  })

  describe('markAsInitiated', () => {
    it('should mark a debit as INITIATED', async () => {
      const tx = await transactionPersistence.store(DTO)
      const debit = tx.debits![0]

      settlementPersistence.addSettlementHash(
        debit.id,
        '0x0000000000000000000000000000000000000000000000000000000000000000'
      )
      const affected = await settlementPersistence.markAsInitiated(debit.id, {
        initTxHash: '0x123',
        initAt: new Date(2024, 1, 1)
      })
      expect(affected).toBe(1)

      const updatedDebit = await settlementPersistence.getById(debit.id)
      expect(updatedDebit.status).toBe('INITIATED')
      expect(updatedDebit.initTxHash).toBe('0x123')
      expect(updatedDebit.initAt).toEqual(new Date(2024, 1, 1))
      expect(updatedDebit.settlementHash).toBe('0x0000000000000000000000000000000000000000000000000000000000000000')
    })
  })

  describe('markAsExecuted', () => {
    it('should mark a debit as EXECUTED', async () => {
      const tx = await transactionPersistence.store(DTO)
      const debit = tx.debits![0]

      const affected = await settlementPersistence.markAsExecuted(debit.id, {
        executionTxHash: '0x123',
        executedAt: new Date(2024, 1, 1)
      })
      expect(affected).toBe(1)

      const updatedDebit = await settlementPersistence.getById(debit.id)
      expect(updatedDebit.status).toBe('EXECUTED')
      expect(updatedDebit.executionTxHash).toBe('0x123')
      expect(updatedDebit.executedAt).toEqual(new Date(2024, 1, 1))
    })
  })
})
