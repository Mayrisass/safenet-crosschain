import { Test, TestingModule } from '@nestjs/testing'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS, randomHex } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'

import { TestDbModule } from '../../libs/test/test-db.module'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafeAlreadyExistException, SafeNotFoundException } from './persistence.error'
import { SafePersistence } from './safe.persistence'

const CHAIN_ID = CHAINS.SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_ADDR2 = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FF'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const SAFE1: Omit<SafenetSafeEntity, 'guarantees'> = {
  chainId: CHAIN_ID,
  safe: SAFE_ADDR,
  guard: GUARD_ADDR,
  active: true
}
const SAFE2: Omit<SafenetSafeEntity, 'guarantees'> = {
  chainId: CHAIN_ID,
  safe: SAFE_ADDR2,
  guard: GUARD_ADDR,
  active: true
}

describe('SafePersistence', () => {
  let safePersistence: SafePersistence
  let repository: Repository<SafenetSafeEntity>
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [TestDbModule, TypeOrmModule.forFeature([SafenetSafeEntity])],
      providers: [SafePersistence]
    }).compile()

    safePersistence = app.get<SafePersistence>(SafePersistence)
    repository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('getByChainIdAndSafeAddress', () => {
    it('should return undefined if not found', async () => {
      const randomAddress = randomHex({ size: 20 })

      expect(await safePersistence.getByChainIdAndSafeAddress(CHAIN_ID, randomAddress)).toBeUndefined()
    })
  })

  describe('getByAddress', () => {
    it('should return one element', async () => {
      await repository.save([SAFE1, SAFE2])
      expect(await safePersistence.getByAddress(SAFE1.safe)).toEqual([SAFE1])
    })
  })

  describe('getAll', () => {
    it('should return all records', async () => {
      await repository.save([SAFE1, SAFE2])
      expect(await safePersistence.getAll()).toEqual([SAFE1, SAFE2])
    })
  })

  describe('store', () => {
    it('should throw a SafeAlreadyExistException', async () => {
      await safePersistence.store(CHAIN_ID, SAFE_ADDR, GUARD_ADDR)
      await expect(safePersistence.store(CHAIN_ID, SAFE_ADDR, GUARD_ADDR)).rejects.toThrow(SafeAlreadyExistException)
    })

    it('should add a new safe', async () => {
      const safe = await safePersistence.store(CHAIN_ID, SAFE_ADDR, GUARD_ADDR)
      expect(safe).toMatchObject({ chainId: CHAIN_ID, safe: SAFE_ADDR, guard: GUARD_ADDR })

      const safe2 = await safePersistence.getByChainIdAndSafeAddress(CHAIN_ID, SAFE_ADDR)
      expect(safe2).toMatchObject({ chainId: CHAIN_ID, safe: SAFE_ADDR, guard: GUARD_ADDR })
    })
  })

  describe('activate/deactivate', () => {
    it('should activate/deactivate a safe', async () => {
      await repository.save([SAFE1])
      const safe = await safePersistence.getByChainIdAndSafeAddress(CHAIN_ID, SAFE_ADDR)
      expect(safe).toMatchObject({ chainId: CHAIN_ID, safe: SAFE_ADDR, guard: GUARD_ADDR, active: true })

      await safePersistence.deactivate(CHAIN_ID, SAFE_ADDR)
      const safe2 = await safePersistence.getByChainIdAndSafeAddress(CHAIN_ID, SAFE_ADDR)
      expect(safe2).toMatchObject({ chainId: CHAIN_ID, safe: SAFE_ADDR, guard: GUARD_ADDR, active: false })

      await safePersistence.activate(CHAIN_ID, SAFE_ADDR)
      const safe3 = await safePersistence.getByChainIdAndSafeAddress(CHAIN_ID, SAFE_ADDR)
      expect(safe3).toMatchObject({ chainId: CHAIN_ID, safe: SAFE_ADDR, guard: GUARD_ADDR, active: true })
    })

    it('should throw a SafeNotFoundException', async () => {
      await expect(safePersistence.activate(CHAIN_ID, SAFE_ADDR)).rejects.toThrow(SafeNotFoundException)
      await expect(safePersistence.deactivate(CHAIN_ID, SAFE_ADDR)).rejects.toThrow(SafeNotFoundException)
    })
  })
})
