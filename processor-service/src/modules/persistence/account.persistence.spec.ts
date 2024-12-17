import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'

import { TestDbModule } from '../../libs/test/test-db.module'
import { AccountPersistence } from './account.persistence'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { AccountAlreadyExistException, SafeAlreadyExistException, SafeNotFoundException } from './persistence.error'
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
      imports: [TestDbModule, PersistenceModule]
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

  describe('addGuaranteeToAccount', () => {
    it('should add a guarantee to an account', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await accountPersistence.addGuaranteeToAccount(SAFE_ADDR, GUARANTEE_ADDR)
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        id: expect.any(String),
        handle: SAFE_ADDR,
        safes: [SAFE1],
        guarantees: [{ guarantee: GUARANTEE_ADDR }]
      })
    })
  })

  describe('removeGuaranteeFromAccount', () => {
    it('should remove a guarantee from an account', async () => {
      await accountPersistence.createAccount(SAFE_ADDR, [SAFE1])
      await accountPersistence.addGuaranteeToAccount(SAFE_ADDR, GUARANTEE_ADDR)
      await accountPersistence.removeGuaranteeFromAccount(SAFE_ADDR, GUARANTEE_ADDR)
      expect(await accountPersistence.getAccountByHandle(SAFE_ADDR)).toMatchObject({
        id: expect.any(String),
        handle: SAFE_ADDR,
        safes: [SAFE1],
        guarantees: []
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
