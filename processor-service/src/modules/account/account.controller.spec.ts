import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import supertest from 'supertest'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { TestDbModule } from '../../libs/test/test-db.module'
import { CHAIN_ID_SEPOLIA, generateAccount } from '../../libs/test/test.utils'
import { SafeNotFoundException } from '../persistence/persistence.error'
import { AccountModule } from './account.module'
import { AccountService } from './account.service'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

describe('AccountController', () => {
  let accountService: AccountService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, AccountModule]
    })
      .overrideProvider(EthereumEventListenerService)
      .useValue(createMock<EthereumEventListenerService>())
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    accountService = app.get(AccountService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('GET /account/:chainId/:safe', () => {
    it('should fail if the Safe is not found', async () => {
      const randomAccount = generateAccount()
      const expectedError = new SafeNotFoundException(randomAccount.address)

      await supertest(app.getHttpServer()).get(`/account/${CHAIN_ID_SEPOLIA}/${randomAccount.address}`).expect({
        statusCode: expectedError.getStatus(),
        message: expectedError.message
      })
    })

    it('should fail if chainId is not supported', async () => {
      const unsupportedChainId = 0

      await supertest(app.getHttpServer())
        .get(`/account/${unsupportedChainId}/${SAFE_ADDR}`)
        .expect({
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Validation failed',
          errors: [{ message: 'Invalid Chain ID', code: 'custom', path: [] }]
        })
    })

    it('should return the Safenet-enabled Safe', async () => {
      await accountService.registerSafe({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guarantees: []
      })

      await supertest(app.getHttpServer())
        .get(`/account/${CHAIN_ID_SEPOLIA}/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          guard: GUARD_ADDR,
          guarantees: []
        })
    })
  })
})
