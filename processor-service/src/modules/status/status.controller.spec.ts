import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import { JSONRPCSample, mockRPCCall } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { TestDbModule } from '../../libs/test/test-db.module'
import { StatusModule } from './status.module'

export const eth_blockNumber: JSONRPCSample = {
  request: {
    method: 'eth_blockNumber',
    id: 1,
    params: [],
    jsonrpc: '2.0'
  },
  response: {
    id: 1,
    jsonrpc: '2.0',
    result: '0x9'
  }
}

describe('Status Controller', () => {
  let configService: ConfigService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, TestDbModule, StatusModule]
    })
      .overrideProvider(EthereumEventListenerService) // EthereumEventListenerService has to be mocked to prevent memory leaks
      .useValue(createMock<EthereumEventListenerService>())
      .useMocker(createMock)
      .compile()

    configService = moduleFixture.get<ConfigService>(ConfigService)

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('about', () => {
    it('should return the /about response', async () => {
      const result = await supertest(app.getHttpServer()).get('/about').expect(200)

      expect(result.body).toEqual({
        name: '@safe-global/safenet-processor-service',
        version: expect.any(String),
        buildNumber: expect.any(String),
        config: {
          chains: configService.get('chains'),
          guards: configService.get('guards'),
          tokens: configService.get('tokens'),
          processors: configService.get('processors.safes'),
          guarantees: configService.get('guarantees')
        }
      })
    })
  })

  describe('health', () => {
    it('should return the /health response (UP)', async () => {
      mockRPCCall('https://rpc_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_base_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_op_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_op_gnosis_chiado.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)

      const result = await supertest(app.getHttpServer()).get('/health').expect(200)
      expect(result.body).toEqual({
        status: 'UP',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: {
              status: 'UP'
            },
            11155111: {
              status: 'UP'
            },
            11155420: {
              status: 'UP'
            },
            84532: {
              status: 'UP'
            }
          }
        }
      })
    })

    it('should return the /health response (DEGRADED)', async () => {
      mockRPCCall('https://rpc_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_base_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_op_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)

      const result = await supertest(app.getHttpServer()).get('/health').expect(200)
      expect(result.body).toEqual({
        status: 'DEGRADED',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: {
              status: 'DOWN',
              error: expect.any(String)
            },
            11155111: {
              status: 'UP'
            },
            11155420: {
              status: 'UP'
            },
            84532: {
              status: 'UP'
            }
          }
        }
      })
    })
  })
})
