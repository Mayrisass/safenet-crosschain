import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, generateAccount } from '@safe-global/safenet-nestjs-shared'
import { Address, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { AllowanceEventsListener } from './allowance.events-listener'
import { AllowanceModule } from './allowance.module'
import { AllowanceService } from './allowance.service'
import { makeApprovalEvent } from './allowance.test.utils'

describe('AllowanceEventsListener', () => {
  let allowanceEventsListener: AllowanceEventsListener
  let allowanceService: AllowanceService
  let accountService: AccountService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, AllowanceModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    allowanceEventsListener = app.get<AllowanceEventsListener>(AllowanceEventsListener)
    allowanceService = app.get<AllowanceService>(AllowanceService)
    accountService = app.get<AccountService>(AccountService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  const mockGetAccountByHandle = (safe?: Address) => {
    if (!safe) {
      jest.spyOn(accountService, 'getAccountByHandle').mockRejectedValue(new AccountNotFoundException('0x1'))
    } else {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValue({
        handle: safe,
        safes: [
          { chainId: CHAINS.SEPOLIA, address: safe, guard: zeroAddress },
          { chainId: CHAINS.BASE_SEPOLIA, address: safe, guard: zeroAddress }
        ],
        guarantees: []
      })
    }
  }

  describe('onApproval', () => {
    it('should not store the allowance for a non-Safenet account', async () => {
      const chainId = CHAINS.SEPOLIA
      const token = generateAccount().address
      const safe = generateAccount().address
      const spender = generateAccount().address

      // Mock the getAccountByHandle service to throw a AccountNotFoundException exception
      mockGetAccountByHandle()

      // Trigger the event
      await allowanceEventsListener.onApproval(
        makeApprovalEvent({
          chainId,
          token,
          owner: safe,
          spender
        })
      )

      // Assert that the allowance was not stored
      const allowances = await allowanceService.getAllowanceSpendersByChainIdAndSafeAndToken(chainId, safe, token)
      expect(allowances.length).toBe(0)
    })

    it('should store the allowance for a Safenet account', async () => {
      const chainId = CHAINS.SEPOLIA
      const token = generateAccount().address
      const safe = generateAccount().address
      const spender = generateAccount().address

      // Mock the getAccountByHandle service to return a Safenet account
      mockGetAccountByHandle(safe)

      // Trigger the event
      await allowanceEventsListener.onApproval(
        makeApprovalEvent({
          chainId,
          token,
          owner: safe,
          spender
        })
      )

      // Assert that the allowance was stored
      const allowances = await allowanceService.getAllowanceSpendersByChainIdAndSafeAndToken(chainId, safe, token)
      expect(allowances.length).toBe(1)
      expect(allowances[0]).toMatchObject({
        chainId,
        safe,
        token,
        spender
      })
    })
  })
})
