import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'

import { TestModules } from '../../libs/test/test.module'
import { DEFAULT_GUARANTEE_DISABLED_AFTER } from '../account/account.service'
import { AccountPersistence } from './account.persistence'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import {
  AccountAlreadyExistException,
  AccountNotFoundException,
  InvalidTimeWindowException,
  SafeAlreadyExistException,
  SafeNotFoundException
} from './persistence.error'
import { PersistenceModule } from './persistence.module'

const CHAIN_ID = CHAINS.SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_ADDR2 = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FF'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const GUARANTEE_ADDR = '0x865544E0599589BA604b0449858695937d571383'

const SAFE1 = {
  chainId: CHAIN_ID,
  address: SAFE_ADDR,
  guard: GUARD_ADDR
}
const SAFE2 = {
  chainId: CHAIN_ID,
  address: SAFE_ADDR2,
  guard: GUARD_ADDR
}

describe('AccountPersistence', () => {
  let accountPersistence: AccountPersistence
  let safeRepository: Repository<SafenetSafeEntity>
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, PersistenceModule]
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    accountPersistence = app.get<AccountPersistence>(AccountPersistence)
    safeRepository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('accountExists', () => {
    it('should return false if account does not exist', async () => {
      expect(await accountPersistence.accountExistsByHandle(SAFE_ADDR)).toBe(false)
    })

    it('should return true if account exists', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      expect(await accountPersistence.accountExistsByHandle(SAFE_ADDR)).toBe(true)
    })
  })

  describe('getAccountByHandle', () => {
    it('should return undefined if not found', async () => {
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toBeUndefined()
    })

    it('should return account if found', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        id: expect.any(String),
        handle: SAFE_ADDR,
        safes: [SAFE1],
        guarantees: []
      })
    })
  })

  describe('createAccount', () => {
    it('should throw a AccountAlreadyExistException', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await expect(accountPersistence.createAccount(SAFE_ADDR, [SAFE1])).rejects.toThrow(AccountAlreadyExistException)
    })

    it('should create a new account', async () => {
      const account = await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      expect(account).toMatchObject({
        id: expect.any(String),
        handle: SAFE_ADDR,
        safes: [SAFE1]
      })
    })
  })

  describe('addSafeToAccount', () => {
    it('should throw a SafeAlreadyExistException', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await expect(accountPersistence.addSafeToAccount(SAFE_ADDR, SAFE1)).rejects.toThrow(SafeAlreadyExistException)
    })

    it('should add a safe to an account', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await accountPersistence.addSafeToAccount(SAFE_ADDR, SAFE2)
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        id: expect.any(String),
        handle: SAFE_ADDR,
        safes: [SAFE1, SAFE2]
      })
    })
  })

  describe('saveGuarantee', () => {
    const time1 = new Date('2024-01-01')
    const time2 = new Date('2024-02-01')
    const time3 = new Date('2024-03-01')
    const time4 = new Date('2024-04-01')

    it('should throw a InvalidTimeWindowException when activeAfter is after inactiveAfter', async () => {
      await expect(
        accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
          activeAfter: time2,
          inactiveAfter: time1
        })
      ).rejects.toThrow(InvalidTimeWindowException)
    })

    it('should throw a GuaranteeNotFoundException when account does not exist', async () => {
      await expect(
        accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
          activeAfter: time1,
          inactiveAfter: time2
        })
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should activate a guarantee to an account', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
        activeAfter: time1,
        inactiveAfter: time2
      })
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        handle: SAFE_ADDR,
        guarantees: [{ guarantee: GUARANTEE_ADDR, activeAfter: time1, inactiveAfter: time2 }]
      })
    })

    it('should update a guarantee to an account', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      // Create the guarantee
      await accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
        activeAfter: time1,
        inactiveAfter: time2
      })
      // Update the guarantee
      await accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
        activeAfter: time3,
        inactiveAfter: time4
      })
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        handle: SAFE_ADDR,
        guarantees: [{ guarantee: GUARANTEE_ADDR, activeAfter: time3, inactiveAfter: time4 }]
      })
    })
  })

  describe('inactivateGuarantee', () => {
    const time1 = new Date('2024-01-01')
    const time2 = new Date('2024-02-01')
    const time3 = new Date('2024-03-01')

    it('should inactivate a guarantee for all accounts', async () => {
      await Promise.all([
        accountPersistence.createAccount(SAFE_ADDR, [SAFE1]),
        accountPersistence.createAccount(SAFE_ADDR2, [SAFE2])
      ])

      await Promise.all([
        accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
          activeAfter: time1,
          inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER
        }),
        accountPersistence.saveGuarantee(SAFE_ADDR2, GUARANTEE_ADDR, {
          activeAfter: time1,
          inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER
        })
      ])

      const affected = await accountPersistence.inactivateGuarantee(GUARANTEE_ADDR, time2)
      expect(affected).toBe(2)

      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        handle: SAFE_ADDR,
        guarantees: [{ guarantee: GUARANTEE_ADDR, activeAfter: time1, inactiveAfter: time2 }]
      })
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR2)).toMatchObject({
        handle: SAFE_ADDR2,
        guarantees: [{ guarantee: GUARANTEE_ADDR, activeAfter: time1, inactiveAfter: time2 }]
      })
    })

    it('should not affect the account if the guarantee is already inactive', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await accountPersistence.saveGuarantee(SAFE_ADDR, GUARANTEE_ADDR, {
        activeAfter: time1,
        inactiveAfter: time2
      })
      const affected = await accountPersistence.inactivateGuarantee(GUARANTEE_ADDR, time3)
      expect(affected).toBe(0)

      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        handle: SAFE_ADDR,
        guarantees: [{ guarantee: GUARANTEE_ADDR, activeAfter: time1, inactiveAfter: time2 }]
      })
    })
  })

  describe('activate/deactivate', () => {
    it('should activate/deactivate a safe', async () => {
      await accountPersistence.createAccount(SAFE1.address, [SAFE1])

      const safe = await safeRepository.findOneBy({ address: SAFE1.address, chainId: CHAIN_ID })
      expect(safe).toMatchObject({ ...SAFE1, active: true })

      await accountPersistence.deactivateSafe(CHAIN_ID, SAFE1.address)
      const safe2 = await safeRepository.findOneBy({ address: SAFE1.address, chainId: CHAIN_ID })
      expect(safe2).toMatchObject({ ...SAFE1, active: false })

      await accountPersistence.activateSafe(CHAIN_ID, SAFE1.address)
      const safe3 = await safeRepository.findOneBy({ address: SAFE1.address, chainId: CHAIN_ID })
      expect(safe3).toMatchObject({ ...SAFE1, active: true })
    })

    it('should throw a SafeNotFoundException', async () => {
      await expect(accountPersistence.activateSafe(CHAIN_ID, SAFE1.address)).rejects.toThrow(SafeNotFoundException)
      await expect(accountPersistence.deactivateSafe(CHAIN_ID, SAFE1.address)).rejects.toThrow(SafeNotFoundException)
    })
  })

  describe('getSafesByAddress', () => {
    it('should return one element', async () => {
      await accountPersistence.createAccount(SAFE1.address, [SAFE1, SAFE2])
      expect(await accountPersistence.getSafesByAddress(SAFE1.address)).toMatchObject([SAFE1])
    })
  })

  describe('getAll', () => {
    it('should return all records', async () => {
      await accountPersistence.createAccount(SAFE1.address, [SAFE1, SAFE2])
      expect(await accountPersistence.getAllSafes()).toEqual([SAFE1, SAFE2])
    })
  })
})
