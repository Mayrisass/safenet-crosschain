import { Test, TestingModule } from '@nestjs/testing'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { TransactionPersistence } from './transaction.persistence'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { ExecTransactionDTO } from '../safenet/dto/exectransaction.dto'
import { Address, Hash } from 'viem'
import { TransactionNotFoundException } from './persistence.error'
import { Repository } from 'typeorm'
import { CHAINS } from '../../libs/config/config.static'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SRC_CHAIN_ID = CHAINS.OP_SEPOLIA
const DEST_CHAIN_ID = CHAINS.BASE_SEPOLIA

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  srcChainId: SRC_CHAIN_ID,
  destChainId: DEST_CHAIN_ID,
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
  }
}
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'
const EXECUTION_HASH: Hash = '0x04bbe8b588257a39966b17440bcf000ac3fc756435217f7764afcb148e736d59'
const SETTLEMENT_HASH: Hash = '0x65863d1a34979746457bb6616de111723c23d8dcdcdc8e68f5aefe85c237c61a'

describe('TransactionPersistence', () => {
  let transactionPersistence: TransactionPersistence
  let repository: Repository<SafenetTransactionEntity>

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetTransactionEntity])
      ],
      controllers: [],
      providers: [TransactionPersistence]
    }).compile()

    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    repository = app.get<Repository<SafenetTransactionEntity>>(getRepositoryToken(SafenetTransactionEntity))
  })

  describe('getById', () => {
    it('should throw a TransactionNotFoundException', async () => {
      await expect(transactionPersistence.getById('donotexisting')).rejects.toThrow(TransactionNotFoundException)
    })
  })

  describe('store', () => {
    it('should store a new Safenet transaction', async () => {
      const tx = await transactionPersistence.store(DTO, PROCESSOR_ADDR, EXECUTION_HASH)
      expect(tx.id).toEqual(expect.any(String))

      const entityToMatch = {
        safe: DTO.safe,
        srcChainId: DTO.srcChainId,
        destChainId: DTO.destChainId,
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
        settlementHash: null,
        status: 'PROCESSING',
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date)
      }
      expect(await transactionPersistence.getById(tx.id)).toMatchObject(entityToMatch)
      expect(await transactionPersistence.getBySafeTxHash(DTO.destChainId, DTO.safeTxHash)).toMatchObject(entityToMatch)
    })
  })

  describe('getProcessingBySafeAndToken', () => {
    it('should find 2/3 processing txs by Safe and Token', async () => {
      await repository.save([
        {
          safe: DTO.safe,
          srcChainId: DTO.srcChainId,
          destChainId: DTO.destChainId,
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
          status: 'PROCESSING',
          id: '64191ab7-ec81-43af-a514-000000000000',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          srcChainId: DTO.srcChainId,
          destChainId: DTO.destChainId,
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
          status: 'PROCESSING',
          id: '64191ab7-ec81-43af-a514-000000000001',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          srcChainId: DTO.srcChainId,
          destChainId: DTO.destChainId,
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
          status: 'SETTLED',
          id: '64191ab7-ec81-43af-a514-000000000002',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ])

      const txs = await transactionPersistence.getProcessingBySafeAndToken(SAFE_ADDR, 'USDC')
      expect(txs.length).toBe(2)
    })
  })

  describe('getAllProcessing', () => {
    it('should find all processing txs (2/3)', async () => {
      await repository.save([
        {
          safe: DTO.safe,
          srcChainId: DTO.srcChainId,
          destChainId: DTO.destChainId,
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
          status: 'PROCESSING',
          id: '64191ab7-ec81-43af-a514-000000000000',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          srcChainId: DTO.srcChainId,
          destChainId: DTO.destChainId,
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
          status: 'PROCESSING',
          id: '64191ab7-ec81-43af-a514-000000000001',
          createdAt: new Date(),
          updatedAt: new Date()
        },
        {
          safe: DTO.safe,
          srcChainId: DTO.srcChainId,
          destChainId: DTO.destChainId,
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
          status: 'SETTLED',
          id: '64191ab7-ec81-43af-a514-000000000002',
          createdAt: new Date(),
          updatedAt: new Date()
        }
      ])

      const txs = await transactionPersistence.getAllProcessingBySrcChainId(SRC_CHAIN_ID)
      expect(txs.length).toBe(2)
    })
  })

  describe('markAsSettled', () => {
    it('should throw TransactionNotFoundException ', async () => {
      await expect(
        transactionPersistence.markAsSettled('64191ab7-ec81-43af-a514-000000000000', SETTLEMENT_HASH)
      ).rejects.toThrow(TransactionNotFoundException)
    })

    it('should mark a transaction as SETTLED', async () => {
      const id = '64191ab7-ec81-43af-a514-000000000000'
      await repository.save({
        safe: DTO.safe,
        srcChainId: DTO.srcChainId,
        destChainId: DTO.destChainId,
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
        status: 'PROCESSING',
        id,
        createdAt: new Date(),
        updatedAt: new Date()
      })

      const tx = await transactionPersistence.markAsSettled(id, SETTLEMENT_HASH)
      expect(tx.status).toBe('SETTLED')
      expect(tx.settlementHash).toBe(SETTLEMENT_HASH)
    })
  })
})
