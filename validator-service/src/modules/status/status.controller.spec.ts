import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import supertest from 'supertest'

import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { TestDbModule } from '../../libs/test/test-db.module'
import { StatusModule } from './status.module'

describe('Status Controller', () => {
  let configService: ConfigService
  let ethereumService: EthereumService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, TestDbModule, StatusModule]
    })
      .useMocker(createMock)
      .compile()

    configService = moduleFixture.get<ConfigService>(ConfigService)
    ethereumService = moduleFixture.get<EthereumService>(EthereumService)
    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('about', () => {
    it('should return the /about response', async () => {
      const result = await supertest(app.getHttpServer()).get('/about').expect(200)

      expect(result.body).toEqual({
        name: '@safe-global/safenet-validator-service',
        version: expect.any(String),
        buildNumber: expect.any(String),
        config: {
          chains: configService.get('chains')
        }
      })
    })
  })

  describe('health', () => {
    it('should return the /health response (UP)', async () => {
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(1000000000000000000n)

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
      jest
        .spyOn(ethereumService, 'getBlockNumber')
        .mockImplementation((chainId) => (chainId === 10200 ? Promise.reject(new Error('test')) : Promise.resolve(1n)))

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
