import { Test, TestingModule } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { Address, Hash } from 'viem'

import { TestDbModule } from '../../libs/test/test-db.module'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TransactionNotFoundException } from './persistence.error'
import { TransactionPersistence } from './transaction.persistence'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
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

describe('TransactionPersistence', () => {
  let transactionPersistence: TransactionPersistence
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [TestDbModule, TypeOrmModule.forFeature([SafenetTransactionEntity])],
      controllers: [],
      providers: [TransactionPersistence]
    }).compile()

    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('getById', () => {
    it('should throw a TransactionNotFoundException', async () => {
      await expect(transactionPersistence.getById('64191ab7-ec81-3fa5-a514-000000000000')).rejects.toThrow(
        TransactionNotFoundException
      )
    })
  })

  describe('store', () => {
    it('should store a new Safenet transaction', async () => {
      const tx = await transactionPersistence.store(DTO, PROCESSOR_ADDR, EXECUTION_HASH)
      expect(tx.id).toEqual(expect.any(String))

      const entityToMatch: SafenetTransactionEntity = {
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
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        fundsSettlements: expect.arrayContaining([
          {
            chainId: DTO.fundsSources[0].chainId,
            amount: DTO.fundsSources[0].amount,
            token: DTO.fundsRequested?.token || '',
            status: 'PROCESSING',
            settlementHash: null,
            id: expect.any(String),
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date)
          },
          {
            chainId: DTO.fundsSources[1].chainId,
            amount: DTO.fundsSources[1].amount,
            token: DTO.fundsRequested?.token || '',
            status: 'PROCESSING',
            settlementHash: null,
            id: expect.any(String),
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date)
          }
        ])
      }

      expect(await transactionPersistence.getById(tx.id)).toMatchObject(entityToMatch)
      expect(await transactionPersistence.getBySafeTxHash(DTO.chainId, DTO.safeTxHash)).toMatchObject(entityToMatch)
    })
  })
})
