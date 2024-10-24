import { Test, TestingModule } from '@nestjs/testing'
import { CHAIN_ID_SEPOLIA, TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { SafeAlreadyExistException, SafeNotFoundException } from './persistence.error'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafePersistence } from './safe.persistence'
import { Repository } from 'typeorm'

const CHAIN_ID = CHAIN_ID_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_ADDR2 = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FF'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const SAFE1 = { chainId: CHAIN_ID, safe: SAFE_ADDR, guard: GUARD_ADDR }
const SAFE2 = { chainId: CHAIN_ID, safe: SAFE_ADDR2, guard: GUARD_ADDR }

describe('SafePersistence', () => {
  let safePersistence: SafePersistence
  let repository: Repository<SafenetSafeEntity>

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetSafeEntity])
      ],
      controllers: [],
      providers: [SafePersistence]
    }).compile()

    safePersistence = app.get<SafePersistence>(SafePersistence)
    repository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
  })

  describe('getByChainIdAndSafeAddress', () => {
    it('should throw a SafeNotFoundException', async () => {
      await expect(safePersistence.getByChainIdAndSafeAddress(CHAIN_ID, 'donotexisting')).rejects.toThrow(
        SafeNotFoundException
      )
    })
  })

  describe('getByChainId', () => {
    it('should return an empty array', async () => {
      expect(await safePersistence.getByChainId(CHAIN_ID)).toEqual([])
    })

    it('should return 2 elements', async () => {
      await repository.save([SAFE1, SAFE2])
      expect(await safePersistence.getByChainId(CHAIN_ID)).toEqual([SAFE1, SAFE2])
    })
  })

  describe('getByAddress', () => {
    it('should return one element', async () => {
      await repository.save([SAFE1, SAFE2])
      expect(await safePersistence.getByAddress(SAFE1.safe)).toEqual([SAFE1])
    })
  })

  describe('getUniqueAddresses', () => {
    it('should return unique addresses', async () => {
      await repository.save([SAFE1, SAFE2])
      expect(await safePersistence.getUniqueAddresses()).toEqual([SAFE1.safe, SAFE2.safe])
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
})
