import { Test, TestingModule } from '@nestjs/testing'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { randomUUID } from 'crypto'
import { Repository } from 'typeorm'
import { Address, Hash } from 'viem'

import { TestDbModule } from '../../libs/test/test-db.module'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { SafenetTransactionEntity, SafenetTransactionFundsSettlementEntity } from './entity/safenet-transaction.entity'
import { SettlementNotFoundException } from './persistence.error'
import { SettlementPersistence } from './settlement.persistence'
import { TransactionPersistence } from './transaction.persistence'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const DEST_CHAIN_ID = CHAINS.BASE_SEPOLIA

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: DEST_CHAIN_ID,
  safeTxHash: '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450',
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
    '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f',
  fundsRequested: {
    token: 'USDC',
    amount: 10000n
  },
  fundsSources: [
    {
      chainId: CHAINS.CHIADO,
      amount: 4950n
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n
    }
  ]
}
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'
const EXECUTION_HASH: Hash = '0x04bbe8b588257a39966b17440bcf000ac3fc756435217f7764afcb148e736d59'
const SETTLEMENT_HASH: Hash = '0x65863d1a34979746457bb6616de111723c23d8dcdcdc8e68f5aefe85c237c61a'

describe('SettlementPersistence', () => {
  let settlementPersistence: SettlementPersistence
  let transactionRepository: Repository<SafenetTransactionEntity>
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [
        TestDbModule,
        TypeOrmModule.forFeature([SafenetTransactionFundsSettlementEntity, SafenetTransactionEntity])
      ],
      controllers: [],
      providers: [TransactionPersistence, SettlementPersistence]
    }).compile()

    transactionRepository = app.get<Repository<SafenetTransactionEntity>>(getRepositoryToken(SafenetTransactionEntity))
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
  })

  describe('getProcessingBySafeAndToken', () => {
    it('should find all processing settlements for a safe and token (4/4)', async () => {
      const transactions: SafenetTransactionEntity[] = [
        {
          safe: DTO.safe,
          chainId: DTO.chainId,
          safeTxHash: DTO.safeTxHash,
          to: DTO.to,
          value: DTO.value,
          data: DTO.data,
          operation: DTO.operation,
          safeTxGas: DTO.safeTxGas,
          baseGas: DTO.baseGas,
          gasPrice: DTO.gasPrice,
          gasToken: DTO.gasToken,
          refundReceiver: DTO.refundReceiver,
          signatures: DTO.signatures,
          fundsReqAmount: DTO.fundsRequested?.amount || 0n,
          fundsReqToken: DTO.fundsRequested?.token || '',
          processor: PROCESSOR_ADDR,
          executionHash: EXECUTION_HASH,
          id: '64191ab7-ec81-43af-a514-000000000000',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          chainId: DTO.chainId,
          safeTxHash: DTO.safeTxHash,
          to: DTO.to,
          value: DTO.value,
          data: DTO.data,
          operation: DTO.operation,
          safeTxGas: DTO.safeTxGas,
          baseGas: DTO.baseGas,
          gasPrice: DTO.gasPrice,
          gasToken: DTO.gasToken,
          refundReceiver: DTO.refundReceiver,
          signatures: DTO.signatures,
          fundsReqAmount: DTO.fundsRequested?.amount || 0n,
          fundsReqToken: DTO.fundsRequested?.token || '',
          processor: PROCESSOR_ADDR,
          executionHash: EXECUTION_HASH,
          id: '64191ab7-ec81-43af-a514-000000000001',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          chainId: DTO.chainId,
          safeTxHash: DTO.safeTxHash,
          to: DTO.to,
          value: DTO.value,
          data: DTO.data,
          operation: DTO.operation,
          safeTxGas: DTO.safeTxGas,
          baseGas: DTO.baseGas,
          gasPrice: DTO.gasPrice,
          gasToken: DTO.gasToken,
          refundReceiver: DTO.refundReceiver,
          signatures: DTO.signatures,
          fundsReqAmount: DTO.fundsRequested?.amount || 0n,
          fundsReqToken: DTO.fundsRequested?.token || '',
          processor: PROCESSOR_ADDR,
          executionHash: EXECUTION_HASH,
          id: '64191ab7-ec81-43af-a514-000000000002',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ]

      // Create settlements for the first 2 transactions, in total it's 2 tx * 2 settlements on different chains = 4
      for (const tx of transactions.slice(0, 2)) {
        tx.fundsSettlements = DTO.fundsSources.map((s) => ({
          chainId: s.chainId,
          amount: s.amount,
          token: DTO.fundsRequested?.token || '',
          status: 'PROCESSING',
          settlementHash: undefined,
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          transaction: tx
        }))
      }

      await transactionRepository.save(transactions)

      const txs = await settlementPersistence.getProcessingBySafeAndToken(SAFE_ADDR, 'USDC')
      expect(txs.length).toBe(4)
    })
  })

  describe('getAllProcessingByChainId', () => {
    it('should find all processing settllements (2/4)', async () => {
      const transactions: SafenetTransactionEntity[] = [
        {
          safe: DTO.safe,
          chainId: DTO.chainId,
          safeTxHash: DTO.safeTxHash,
          to: DTO.to,
          value: DTO.value,
          data: DTO.data,
          operation: DTO.operation,
          safeTxGas: DTO.safeTxGas,
          baseGas: DTO.baseGas,
          gasPrice: DTO.gasPrice,
          gasToken: DTO.gasToken,
          refundReceiver: DTO.refundReceiver,
          signatures: DTO.signatures,
          fundsReqAmount: DTO.fundsRequested?.amount || 0n,
          fundsReqToken: DTO.fundsRequested?.token || '',
          processor: PROCESSOR_ADDR,
          executionHash: EXECUTION_HASH,
          id: '64191ab7-ec81-43af-a514-000000000000',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          chainId: DTO.chainId,
          safeTxHash: DTO.safeTxHash,
          to: DTO.to,
          value: DTO.value,
          data: DTO.data,
          operation: DTO.operation,
          safeTxGas: DTO.safeTxGas,
          baseGas: DTO.baseGas,
          gasPrice: DTO.gasPrice,
          gasToken: DTO.gasToken,
          refundReceiver: DTO.refundReceiver,
          signatures: DTO.signatures,
          fundsReqAmount: DTO.fundsRequested?.amount || 0n,
          fundsReqToken: DTO.fundsRequested?.token || '',
          processor: PROCESSOR_ADDR,
          executionHash: EXECUTION_HASH,
          id: '64191ab7-ec81-43af-a514-000000000001',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          chainId: DTO.chainId,
          safeTxHash: DTO.safeTxHash,
          to: DTO.to,
          value: DTO.value,
          data: DTO.data,
          operation: DTO.operation,
          safeTxGas: DTO.safeTxGas,
          baseGas: DTO.baseGas,
          gasPrice: DTO.gasPrice,
          gasToken: DTO.gasToken,
          refundReceiver: DTO.refundReceiver,
          signatures: DTO.signatures,
          fundsReqAmount: DTO.fundsRequested?.amount || 0n,
          fundsReqToken: DTO.fundsRequested?.token || '',
          processor: PROCESSOR_ADDR,
          executionHash: EXECUTION_HASH,
          id: '64191ab7-ec81-43af-a514-000000000002',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ]

      // Create settlements for the first 2 transactions, in total it's 2 tx * 2 settlements on different chains = 4
      for (const tx of transactions.slice(0, 2)) {
        tx.fundsSettlements = DTO.fundsSources.map((s) => ({
          chainId: s.chainId,
          amount: s.amount,
          token: DTO.fundsRequested?.token || '',
          status: 'PROCESSING',
          settlementHash: undefined,
          id: randomUUID(),
          createdAt: new Date(),
          updatedAt: new Date(),
          transaction: tx
        }))
      }

      await transactionRepository.save(transactions)

      for (const chainId of DTO.fundsSources.map((s) => s.chainId)) {
        const txs = await settlementPersistence.getAllProcessingByChainId(chainId)
        expect(txs.length).toBe(2)
      }
    })
  })

  describe('markAsSettled', () => {
    it('should throw SettlementNotFoundException', async () => {
      await expect(
        settlementPersistence.markAsSettled('64191ab7-ec81-43af-a514-000000000000', SETTLEMENT_HASH)
      ).rejects.toThrow(SettlementNotFoundException)
    })

    it('should mark a settlement as SETTLED', async () => {
      const transactionId = '64191ab7-ec81-43af-a514-000000000000'

      const settlementIds = DTO.fundsSources.map(() => randomUUID())

      const transaction: SafenetTransactionEntity = {
        safe: DTO.safe,
        chainId: DTO.chainId,
        safeTxHash: DTO.safeTxHash,
        to: DTO.to,
        value: DTO.value,
        data: DTO.data,
        operation: DTO.operation,
        safeTxGas: DTO.safeTxGas,
        baseGas: DTO.baseGas,
        gasPrice: DTO.gasPrice,
        gasToken: DTO.gasToken,
        refundReceiver: DTO.refundReceiver,
        signatures: DTO.signatures,
        fundsReqAmount: DTO.fundsRequested?.amount || 0n,
        fundsReqToken: DTO.fundsRequested?.token || '',
        processor: PROCESSOR_ADDR,
        executionHash: EXECUTION_HASH,
        id: transactionId,
        createdAt: new Date(),
        updatedAt: new Date(),
        fundsSettlements: []
      }

      // Making typescript happy as it doesn't want just the transactionId
      // but the whole transaction entity
      transaction.fundsSettlements = DTO.fundsSources.map((s, i) => ({
        chainId: s.chainId,
        amount: s.amount,
        token: DTO.fundsRequested?.token || '',
        status: 'PROCESSING',
        settlementHash: undefined,
        id: settlementIds[i],
        createdAt: new Date(),
        updatedAt: new Date(),
        transaction
      }))

      await transactionRepository.save(transaction)

      for (const settlementId of settlementIds) {
        const settlement = await settlementPersistence.markAsSettled(settlementId, SETTLEMENT_HASH)
        expect(settlement.status).toBe('SETTLED')
        expect(settlement.settlementHash).toBe(SETTLEMENT_HASH)
      }
    })
  })
})
