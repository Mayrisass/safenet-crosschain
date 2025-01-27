import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import { EthereumService } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { TestModules } from '../../libs/test/test.module'
import { StatusModule } from './status.module'

describe('Status Controller', () => {
  let configService: ConfigService
  let ethereumService: EthereumService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, StatusModule]
    })
      .useMocker(createMock)
      .compile()

    configService = moduleFixture.get<ConfigService>(ConfigService)

    app = moduleFixture.createNestApplication()
    await app.init()

    ethereumService = moduleFixture.get<EthereumService>(EthereumService)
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
          guards: Object.entries(configService.getOrThrow<Record<number, SmartContractConfig>>('guards')).reduce(
            (acc, [chainId, { address }]) => ({ ...acc, [chainId]: address }),
            {}
          ),
          settlementEngines: Object.entries(
            configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')
          ).reduce((acc, [chainId, { address }]) => ({ ...acc, [chainId]: address }), {}),
          tokens: configService.get('tokens'),
          processors: configService.get('processors.safes'),
          guarantees: configService.get('guarantees')
        }
      })
    })
  })

  describe('health', () => {
    it('should return the /health response (UP)', async () => {
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(100n)

      const result = await supertest(app.getHttpServer()).get('/health').expect(200)
      expect(result.body).toEqual({
        status: 'UP',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: {
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            },
            11155111: {
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            },
            11155420: {
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            },
            84532: {
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            }
          },
          eventsListeners: []
        }
      })
    })

    it('should return the /health response (DEGRADED)', async () => {
      jest.spyOn(ethereumService, 'getBlockNumber').mockImplementation((chainId) => {
        if (chainId === 10200) {
          return Promise.reject(new Error('test'))
        }
        return Promise.resolve(100n)
      })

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
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            },
            11155420: {
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            },
            84532: {
              status: 'UP',
              info: {
                latestBlock: '100'
              }
            }
          },
          eventsListeners: []
        }
      })
    })
  })
})
