import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, generateAccount, Safe, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'

import { TestModules } from '../../libs/test/test.module'
import { AllowanceService } from '../allowance/allowance.service'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { AccountEventsListener } from './account.events-listener'
import { AccountModule } from './account.module'
import { AccountService, DEFAULT_GUARANTEE_DISABLED_AFTER } from './account.service'
import { makeGuaranteeInstalledEvent } from './account.test.utils'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const GUARANTEE_ADDR = '0x4838B106FCe9647Bdf1E7877BF73cE8B0BAD5f97'

describe('AccountController', () => {
  let accountService: AccountService
  let accountEventsListener: AccountEventsListener
  let allowanceService: AllowanceService
  let safeTransactionService: SafeTransactionService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, AccountModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    accountService = app.get(AccountService)
    accountEventsListener = app.get(AccountEventsListener)
    allowanceService = app.get(AllowanceService)
    safeTransactionService = app.get(SafeTransactionService)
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
      // Mock necessary services
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
        createMock<Safe>({
          chainId: CHAINS.SEPOLIA,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValue()
      jest.spyOn(allowanceService, 'loadPastAllowancesSpenders').mockResolvedValue([])

      await accountService.registerSafe({
        chainId: CHAINS.SEPOLIA,
        safeAddress: SAFE_ADDR,
        blockNumber: BigInt(1704067200)
      })
      await accountService.registerSafe({
        chainId: CHAINS.BASE_SEPOLIA,
        safeAddress: SAFE_ADDR,
        blockNumber: BigInt(1704067200)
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
      // Mock necessary services
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
        createMock<Safe>({
          chainId: CHAINS.SEPOLIA,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValueOnce()
      jest.spyOn(allowanceService, 'loadPastAllowancesSpenders').mockResolvedValue([])

      // Register the Safenet account
      await accountService.registerSafe({
        chainId: CHAINS.SEPOLIA,
        safeAddress: SAFE_ADDR,
        blockNumber: BigInt(1704067200)
      })

      // Install a Guarantee
      await accountEventsListener.onGuaranteeInstalled(
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, BigInt(1704067200))
      )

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
