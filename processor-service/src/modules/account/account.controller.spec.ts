import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, generateAccount } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'

import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { TestDbModule } from '../../libs/test/test-db.module'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { AccountModule } from './account.module'
import { AccountService, DEFAULT_GUARANTEE_DISABLED_AFTER } from './account.service'
import { makeGuaranteeInstalledEvent } from './account.service.spec'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const GUARANTEE_ADDR = '0x4838B106FCe9647Bdf1E7877BF73cE8B0BAD5f97'

describe('AccountController', () => {
  let accountService: AccountService
  let ethereumService: EthereumService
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
    ethereumService = app.get(EthereumService)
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

    it('should return a 404 if the account is not registered', async () => {
      await supertest(app.getHttpServer()).get(`/account/${SAFE_ADDR}`).expect(HttpStatus.NOT_FOUND)
    })

    it('should return the Safenet account with 2 Safes and no guarantees', async () => {
      jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValue()

      await accountService.registerSafe({
        chainId: CHAINS.SEPOLIA,
        safeAddress: SAFE_ADDR
      })
      await accountService.registerSafe({
        chainId: CHAINS.BASE_SEPOLIA,
        safeAddress: SAFE_ADDR
      })

      await supertest(app.getHttpServer())
        .get(`/account/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          handle: SAFE_ADDR,
          safes: [
            {
              chainId: CHAINS.SEPOLIA,
              address: SAFE_ADDR,
              guard: GUARD_ADDR
            },
            {
              chainId: CHAINS.BASE_SEPOLIA,
              address: SAFE_ADDR,
              guard: GUARD_ADDR
            }
          ],
          guarantees: []
        })
    })

    it('should return the Safenet account with guarantees', async () => {
      // Skip storage proof check
      jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValueOnce()

      // Register the Safenet account
      await accountService.registerSafe({
        chainId: CHAINS.SEPOLIA,
        safeAddress: SAFE_ADDR
      })

      // Install a Guarantee
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValue(new Date('2024-01-01'))
      await accountService.onGuaranteeInstalled(CHAINS.SEPOLIA, makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR))

      await supertest(app.getHttpServer())
        .get(`/account/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          handle: SAFE_ADDR,
          safes: [
            {
              chainId: CHAINS.SEPOLIA,
              address: SAFE_ADDR,
              guard: GUARD_ADDR
            }
          ],
          guarantees: [
            {
              guarantee: GUARANTEE_ADDR,
              activeAfter: new Date('2024-01-01').toISOString(),
              inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER.toISOString()
            }
          ]
        })
    })
  })
})
