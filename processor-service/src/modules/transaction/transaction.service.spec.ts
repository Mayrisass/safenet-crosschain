import { Test, TestingModule } from '@nestjs/testing'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { TransactionService } from './transaction.service'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { ExecTransactionDTO } from '../safenet/dto/exectransaction.dto'
import { Address, Hash } from 'viem'
import { TransactionNotFoundException } from './transaction.error'

describe('TransactionService', () => {
  let transactionService: TransactionService

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetTransactionEntity])
      ],
      controllers: [],
      providers: [TransactionService]
    }).compile()

    transactionService = app.get<TransactionService>(TransactionService)
  })

  describe('read', () => {
    it('should throw a TransactionNotFoundException', async () => {
      await expect(() => transactionService.read('donotexisting')).rejects.toThrow(TransactionNotFoundException)
    })
  })

  describe('add', () => {
    it('should add a new transaction', async () => {
      const dto: ExecTransactionDTO = {
        safe: '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE',
        srcChainId: 11155111,
        destChainId: 84532,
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

      const tx = await transactionService.add(dto, processor, hash)
      expect(tx.id).toEqual(expect.any(String))

      const tx2 = await transactionService.read(tx.id)
      expect(tx2).toMatchObject({
        ...dto,
        processor,
        executionHash: hash,
        settlementHash: null,
        status: 'PROCESSING',
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date)
      })
    })
  })
})
