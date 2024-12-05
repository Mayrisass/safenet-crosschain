import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import supertest from 'supertest'
import { Address, Hash } from 'viem'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { QueueManager } from '../../libs/queue/queue.manager'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { CHAIN_ID_SEPOLIA, generateAccount, randomHex } from '../../libs/test/test.utils'
import { TransactionService } from '../transaction/transaction.service'
import {
  ExecutedMultisigTxEventDTO,
  NewConfirmationEventDTO,
  PendingMultisigTxEventDTO,
  WebhookAllEventDTO
} from './dto/webhooks.event.dto'
import { WebhooksModule } from './webhooks.module'

const authorization = `Basic ${Buffer.from('testUser:testPass').toString('base64')}`

export const makeWebhookEvent = ({
  type,
  chainId = CHAIN_ID_SEPOLIA,
  safeAddress,
  safeTxHash,
  owner
}: {
  type: 'NEW_CONFIRMATION' | 'PENDING_MULTISIG_TRANSACTION' | 'EXECUTED_MULTISIG_TRANSACTION'
  chainId?: number
  safeAddress?: Address
  safeTxHash?: Hash
  owner?: Address
}): WebhookAllEventDTO => {
  const base = {
    chainId,
    address: safeAddress || generateAccount().address,
    type,
    safeTxHash: safeTxHash || randomHex({ size: 32 })
  }

  switch (type) {
    case 'PENDING_MULTISIG_TRANSACTION':
      return base as PendingMultisigTxEventDTO
    case 'NEW_CONFIRMATION':
      return {
        ...base,
        owner: owner || generateAccount().address
      } as NewConfirmationEventDTO
    case 'EXECUTED_MULTISIG_TRANSACTION':
      return {
        ...base,
        failed: false,
        txHash: randomHex({ size: 32 })
      } as ExecutedMultisigTxEventDTO
    default:
      throw new Error(`Unsupported webhook event type: ${type}`)
  }
}

describe('Webhooks Controller', () => {
  let app: INestApplication
  let transactionService: TransactionService

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, WebhooksModule]
    })
      .overrideProvider(EthereumEventListenerService) // EthereumEventListenerService has to be mocked to prevent memory leaks
      .useValue(createMock<EthereumEventListenerService>())
      .overrideProvider(QueueManager) // QueueManager has to be mocked to prevent memory leaks
      .useValue(createMock<QueueManager>())
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    transactionService = await app.get(TransactionService)
    jest.spyOn(transactionService, 'addTransactionToExecutionQueue').mockResolvedValueOnce({} as any)
  })

  afterEach(async () => {
    await app.close()
  })

  describe('POST /webhooks', () => {
    it('should successfully consume a NEW_CONFIRMATION event', async () => {
      const event = makeWebhookEvent({
        type: 'NEW_CONFIRMATION'
      })

      await supertest(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', authorization)
        .send(event)
        .expect(HttpStatus.ACCEPTED)

      expect(transactionService.addTransactionToExecutionQueue).toHaveBeenCalledWith({
        chainId: event.chainId,
        safe: event.address,
        safeTxHash: event.safeTxHash
      })
    })

    it('should successfully consume a PENDING_MULTISIG_TRANSACTION event', async () => {
      const event = makeWebhookEvent({
        type: 'PENDING_MULTISIG_TRANSACTION'
      })

      await supertest(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', authorization)
        .send(event)
        .expect(HttpStatus.ACCEPTED)

      expect(transactionService.addTransactionToExecutionQueue).toHaveBeenCalledWith({
        chainId: event.chainId,
        safe: event.address,
        safeTxHash: event.safeTxHash
      })
    })

    it('should fail for an unsupported event type', async () => {
      const event = makeWebhookEvent({
        type: 'EXECUTED_MULTISIG_TRANSACTION'
      })

      await supertest(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', authorization)
        .send(event)
        .expect(HttpStatus.ACCEPTED)

      expect(transactionService.addTransactionToExecutionQueue).toHaveBeenCalledTimes(0)
    })

    it('should fail for an invalid event', async () => {
      const event = { foo: 'bar' }

      await supertest(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', authorization)
        .send(event)
        .expect(HttpStatus.BAD_REQUEST)

      expect(transactionService.addTransactionToExecutionQueue).toHaveBeenCalledTimes(0)
    })

    it('should fail for an invalid authrorization', async () => {
      const invalidAuthorization = `Basic ${Buffer.from('invalidUser:invalidPass').toString('base64')}`
      const event = { foo: 'bar' }

      await supertest(app.getHttpServer())
        .post('/webhooks')
        .set('Authorization', invalidAuthorization)
        .send(event)
        .expect(HttpStatus.UNAUTHORIZED)
    })

    it('should fail without authorization header', async () => {
      const event = { foo: 'bar' }

      await supertest(app.getHttpServer()).post('/webhooks').send(event).expect(HttpStatus.UNAUTHORIZED)
    })
  })
})
