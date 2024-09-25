import { Test, TestingModule } from '@nestjs/testing'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { TransactionPersistence } from './transaction.persistence'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { ExecTransactionDTO } from '../safenet/dto/exectransaction.dto'
import { Address, Hash } from 'viem'
import { TransactionNotFoundException } from './persistence.error'

describe('TransactionPersistence', () => {
  let transactionPersistence: TransactionPersistence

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
  })

  describe('getById', () => {
    it('should throw a TransactionNotFoundException', async () => {
      await expect(transactionPersistence.getById('donotexisting')).rejects.toThrow(TransactionNotFoundException)
    })
  })

  describe('store', () => {
    it('should store a new Safenet transaction', async () => {
      const dto: ExecTransactionDTO = {
        safe: '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE',
        srcChainId: 11155111,
        destChainId: 84532,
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
        fundsReqToken: 'USDC',
        fundsReqAmount: 10000n
      }
      const processor: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'
      const hash: Hash = '0x04bbe8b588257a39966b17440bcf000ac3fc756435217f7764afcb148e736d59'

      const tx = await transactionPersistence.store(dto, processor, hash)
      expect(tx.id).toEqual(expect.any(String))

      const toMatch = {
        ...dto,
        processor,
        executionHash: hash,
        settlementHash: null,
        status: 'PROCESSING',
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date)
      }
      expect(await transactionPersistence.getById(tx.id)).toMatchObject(toMatch)
      expect(await transactionPersistence.getBySafeTxHash(dto.destChainId, dto.safeTxHash)).toMatchObject(toMatch)
    })
  })
})
