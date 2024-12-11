import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'
import { Address, Hex, Log, padHex, zeroAddress } from 'viem'

import { TestDbModule } from '../../libs/test/test-db.module'
import { SafenetSafeEntity } from '../persistence/entity/safenet-safe.entity'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { AccountModule } from './account.module'
import { AccountService } from './account.service'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

describe('AccountService', () => {
  let accountService: AccountService
  let safeRepository: Repository<SafenetSafeEntity>
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, AccountModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    accountService = app.get<AccountService>(AccountService)
    safeRepository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('register/unregister a Safenet-enabled Safe', () => {
    const makeChangedGuardEvent = (safeAddress: Address, guardAddress: Address) =>
      ({
        eventName: 'ChangedGuard',
        address: safeAddress,
        blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
        blockNumber: 5338747n,
        data: '0x',
        logIndex: 65,
        removed: false,
        topics: [
          '0x1151116914515bc0891ff9047a6cb32cf902546f83066499bcf8ba33d2353fa2',
          padHex(guardAddress as Hex, { size: 32 })
        ],
        transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
        transactionIndex: 50
      }) as Log

    it('should register sucessfully a Safenet-enabled Safe with some guarantees', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event)

      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          }
        ],
        guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
      })
    })

    it('should do nothing if the Safe is already registered', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event)
      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          }
        ],
        guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
      })
    })

    it('should unregister a Safenet-enabled Safe', async () => {
      const event1 = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event1)
      const event2 = makeChangedGuardEvent(SAFE_ADDR, zeroAddress)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event2)

      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [],
        guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
      })

      const safe = await safeRepository.findOneBy({ address: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toMatchObject({ chainId: CHAIN_ID_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR, active: false })
    })

    it('should do nothing if the Safe is not registered', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, zeroAddress)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event)

      const safe = await safeRepository.findOneBy({ address: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toBeNull()
      await expect(accountService.getAccountByHandle(SAFE_ADDR)).rejects.toThrow(AccountNotFoundException)
    })
  })
})
