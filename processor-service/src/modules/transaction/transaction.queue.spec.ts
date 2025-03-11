import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { Job } from 'bullmq'

import { TestModules } from '../../libs/test/test.module'
import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { TransactionModule } from './transaction.module'
import { TransactionQueue } from './transaction.queue'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'

const EXEC_TX_REQUEST: ExecTransactionRequestDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  safeTxHash: SAFE_TX_HASH
}

describe('TransactionQueue', () => {
  let transactionQueue: TransactionQueue

  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, TransactionModule],
      controllers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    transactionQueue = app.get<TransactionQueue>(TransactionQueue)
  })

  afterEach(async () => {
    await app.close()
  })

  describe('addTransactionToExecutionQueue', () => {
    it('should add a transaction to the execution queue', async () => {
      const job = await transactionQueue.addTransactionToExecutionQueue(EXEC_TX_REQUEST)
      expect(job).toEqual(expect.any(Job))
    })
  })
})
