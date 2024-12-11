import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, generateAccount } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'

import { TestConfigModule } from '../../libs/test/test-config.module'
import { TestDbModule } from '../../libs/test/test-db.module'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { AccountModule } from './account.module'
import { AccountService } from './account.service'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

describe('AccountController', () => {
  let accountService: AccountService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, TestDbModule, AccountModule]
    })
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

  describe('GET /account/:handle', () => {
    it('should fail if the Account is not found', async () => {
      const randomAccount = generateAccount()
      const expectedError = new AccountNotFoundException(randomAccount.address)

      await supertest(app.getHttpServer()).get(`/account/${randomAccount.address}`).expect({
        statusCode: expectedError.getStatus(),
        message: expectedError.message
      })
    })

    it('should return the Safenet account', async () => {
      await accountService.registerSafe({
        chainId: CHAIN_ID_SEPOLIA,
        safeAddress: SAFE_ADDR,
        guarantees: []
      })

      await supertest(app.getHttpServer())
        .get(`/account/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          handle: SAFE_ADDR,
          safes: [
            {
              chainId: CHAIN_ID_SEPOLIA,
              address: SAFE_ADDR,
              guard: GUARD_ADDR
            }
          ],
          guarantees: []
        })
    })
  })
})
