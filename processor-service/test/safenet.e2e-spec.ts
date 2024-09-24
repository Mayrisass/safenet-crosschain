import { Test, TestingModule } from '@nestjs/testing'
import { HttpStatus, INestApplication } from '@nestjs/common'
import * as request from 'supertest'
import { AppModule } from '../src/app.module'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../src/libs/test/test.utils'
import { EthereumERC20Service } from '../src/libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../src/libs/safe/safe.service'

describe('AppController (e2e)', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [ConfigModule.forRoot(TEST_CONFIG), TypeOrmModule.forRoot(TEST_DB_CONFIG), AppModule]
    })
      .overrideProvider(EthereumERC20Service)
      .useValue({
        getToken: ({ token }) => ({
          address: token,
          name: 'USDC',
          symbol: 'USDC',
          decimals: 6
        }),
        getBalance: ({}) => 1000000000n, // 1000.000000 USDC
        getAllowance: ({}) => 1000000000n // 1000.000000 USDC
      })

      .overrideProvider(SafeService)
      .useValue({
        loadSafe: () => ({
          address: '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE',
          owners: ['0x0000000000000000000000000000000000000001'],
          threshold: 1,
          nonce: 0,
          version: '1.3.0',
          guard: '0x865544E0599589BA604b0449858695937d571382'
        }),
        createSafeTransaction: () => {},
        signSafeTransaction: () => {},
        executeSafeTransaction: () => '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'
      })
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  it('return true', () => {
    expect(true).toBe(true)
  })

  it('/tx (POST)', async () => {
    const { body, status } = await request(app.getHttpServer()).post('/tx').send({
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
      signatures: '0x000111',
      fundsReqToken: 'USDC',
      fundsReqAmount: 10000n
    })

    expect(status).toEqual(HttpStatus.CREATED)
    expect(body.id).toEqual(expect.any(String))
    expect(body.safe).toEqual('0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE')
  })
})
