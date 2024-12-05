import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import supertest from 'supertest'

import { AppModule } from '../src/app.module'
import { DbModule } from '../src/libs/db/db.module'
import { QueueManager } from '../src/libs/queue/queue.manager'
import { TestConfigModule } from '../src/libs/test/test-config.module'
import { TestDbModule } from '../src/libs/test/test-db.module'
import { CHAIN_ID_SEPOLIA, JSONRPCSample, mockRPCCall } from '../src/libs/test/test.utils'

const CHAIN_ID = CHAIN_ID_SEPOLIA
const RPC_ENDPOINT = 'https://rpc_sepolia.m00ck.com' // match .env.test.yaml

const eth_getTransactionCount: JSONRPCSample = {
  request: {
    method: 'eth_getTransactionCount',
    params: ['0x0000000000000000000000000000000000000001', 'latest'],
    id: 17,
    jsonrpc: '2.0'
  },
  response: {
    id: 17,
    jsonrpc: '2.0',
    result: '0x9'
  }
}

const eth_getBlockByNumber: JSONRPCSample = {
  request: {
    method: 'eth_getBlockByNumber',
    params: ['latest', false],
    id: 18,
    jsonrpc: '2.0'
  },
  response: {
    id: 18,
    jsonrpc: '2.0',
    result: {
      baseFeePerGas: '0x322f195d1e',
      blobGasUsed: '0x60000'
    }
  }
}

describe('JSONRPCController (e2e)', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideModule(ConfigModule)
      .useModule(TestConfigModule)
      .overrideModule(DbModule)
      .useModule(TestDbModule)
      .overrideProvider(QueueManager) // QueueManager has to be mocked to prevent memory leaks
      .useValue(createMock<QueueManager>())
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    // This is needed to close the connection to the database and the workers/queues
    await app.close()
  })

  describe('input validation', () => {
    it('should fail due to invalid chainId', async () => {
      const { request } = eth_getTransactionCount
      await supertest(app.getHttpServer())
        .post(`/jsonrpc/invalid_chain_id`)
        .send(request)
        .expect(HttpStatus.BAD_REQUEST)
    })

    it('should fail due to invalid request', async () => {
      const { request } = eth_getTransactionCount
      await supertest(app.getHttpServer())
        .post(`/jsonrpc/${CHAIN_ID}`)
        .send({ ...request, params: 'invalid' })
        .expect(HttpStatus.BAD_REQUEST)
    })
  })

  describe('forward', () => {
    it('should succesfully forward a single request (eth_getTransactionCount)', async () => {
      const { request, response } = eth_getTransactionCount

      mockRPCCall(RPC_ENDPOINT, request, response)

      await supertest(app.getHttpServer())
        .post(`/jsonrpc/${CHAIN_ID}`)
        .send(request)
        .expect(HttpStatus.OK)
        .expect(response)
    })

    it('should succesfully forward a multi request (eth_getTransactionCount, eth_getBlockByNumber)', async () => {
      const { request: req1, response: resp1 } = eth_getTransactionCount
      const { request: req2, response: resp2 } = eth_getBlockByNumber

      mockRPCCall(RPC_ENDPOINT, req1, resp1)
      mockRPCCall(RPC_ENDPOINT, req2, resp2)

      await supertest(app.getHttpServer())
        .post(`/jsonrpc/${CHAIN_ID}`)
        .send([req1, req2])
        .expect(HttpStatus.OK)
        .expect([resp1, resp2])
    })
  })
})
