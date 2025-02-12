import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { CHAINS, generateAccount } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'

import { TestModules } from '../../libs/test/test.module'
import { AllowancePersistence } from './allowance.persistence'
import { SafenetAllowanceEntity } from './entity/safenet-allowance.entity'
import { PersistenceModule } from './persistence.module'

const SAFE_ADDR1 = '0xD86DD0F35ef6349E22F992112Fd817c7f3Aa5374'
const SAFE_ADDR2 = '0x496a3Fc15209350487F7136b7c3c163F9204eE70'
const TOKEN_ADDR = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'
const SPENDER1_ADDR = generateAccount().address
const SPENDER2_ADDR = generateAccount().address
const ALLOWANCES = [
  {
    chainId: CHAINS.SEPOLIA,
    safe: SAFE_ADDR1,
    token: TOKEN_ADDR,
    spender: SPENDER1_ADDR
  },
  {
    chainId: CHAINS.SEPOLIA,
    safe: SAFE_ADDR1,
    token: TOKEN_ADDR,
    spender: SPENDER2_ADDR
  },
  {
    chainId: CHAINS.SEPOLIA,
    safe: SAFE_ADDR2,
    token: TOKEN_ADDR,
    spender: SPENDER1_ADDR
  }
]

describe('AllowancePersistence', () => {
  let allowancePersistence: AllowancePersistence
  let allowanceRepository: Repository<SafenetAllowanceEntity>
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, PersistenceModule]
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    allowancePersistence = app.get<AllowancePersistence>(AllowancePersistence)
    allowanceRepository = app.get<Repository<SafenetAllowanceEntity>>(getRepositoryToken(SafenetAllowanceEntity))
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('saveAllowances', () => {
    it('should store 3 allowances', async () => {
      await allowancePersistence.saveAllowances(ALLOWANCES)

      const allowances = await allowanceRepository.find()
      expect(allowances.length).toBe(3)
      expect(allowances).toMatchObject(ALLOWANCES)
    })
  })

  describe('loadAllowances', () => {
    it('should load 2 allowances for SAFE_ADDR1', async () => {
      await allowancePersistence.saveAllowances(ALLOWANCES)

      const allowances = await allowancePersistence.loadAllowances(CHAINS.SEPOLIA, SAFE_ADDR1, TOKEN_ADDR)
      expect(allowances.length).toBe(2)
      expect(allowances).toEqual(
        expect.arrayContaining(
          ALLOWANCES.filter((allowance) => allowance.safe === SAFE_ADDR1).map((allowance) => ({
            id: expect.any(String),
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date),
            ...allowance
          }))
        )
      )
    })
  })
})
