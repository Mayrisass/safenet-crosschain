import { HttpStatus, INestApplication } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import request from 'supertest'

import { AppModule } from '../src/app.module'
import { DbModule } from '../src/libs/db/db.module'
import { EthereumService } from '../src/libs/ethereum/ethereum.service'
import { TestConfigModule } from '../src/libs/test/test-config.module'
import { TestDbModule } from '../src/libs/test/test-db.module'

describe('SafenetController (e2e)', () => {
  let app: INestApplication
  let ethereumService: EthereumService

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideModule(ConfigModule)
      .useModule(TestConfigModule)
      .overrideModule(DbModule)
      .useModule(TestDbModule)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    ethereumService = app.get<EthereumService>(EthereumService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  it('/about (GET)', async () => {
    const { status, body } = await request(app.getHttpServer()).get(`/about`)

    expect(status).toBe(HttpStatus.OK)
    expect(body).toMatchObject({
      name: '@safe-global/safenet-processor-service',
      version: expect.any(String),
      buildNumber: expect.any(String),
      config: {
        chains: [84532, 11155111, 11155420, 10200],
        guards: {
          '10200': '0xe777Da45d25a39D2425736e71a8aC55842B5b508',
          '84532': '0x865544E0599589BA604b0449858695937d571382',
          '11155111': '0x865544E0599589BA604b0449858695937d571382',
          '11155420': '0x865544E0599589BA604b0449858695937d571382'
        },
        tokens: {
          USDC: {
            '10200': '0x15b589aaF6Fb3f8F0DAB783F57a0e0B3AC31177a',
            '84532': '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
            '11155111': '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
            '11155420': '0x5fd84259d66Cd46123540766Be93DFE6D43130D7'
          },
          DAI: {
            '10200': '0xA916c50a541510C5400EF71E5419C766851b9D44',
            '84532': '0xE6F6e27c0BF1a4841E3F09d03D7D31Da8eAd0a27',
            '11155111': '0xB4F1737Af37711e9A5890D9510c9bB60e170CB0D',
            '11155420': '0x0091f4e75a03C11cB9be8E3717219005eb780D89'
          }
        },
        processors: {
          '10200': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD',
          '84532': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD',
          '11155111': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD',
          '11155420': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD'
        }
      }
    })
  })

  it('/health (GET)', async () => {
    jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(100n)

    await request(app.getHttpServer())
      .get(`/health`)
      .expect(HttpStatus.OK)
      .expect({
        status: 'UP',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: { status: 'UP', info: { latestBlock: 100n } },
            84532: { status: 'UP', info: { latestBlock: 100n } },
            11155111: { status: 'UP', info: { latestBlock: 100n } },
            11155420: { status: 'UP', info: { latestBlock: 100n } }
          },
          eventsListeners: []
        }
      })
  })
})
