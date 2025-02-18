import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { CHAINS, SafeTransactionService, EthereumService, generateAccount } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'
import { Address, Hex, zeroAddress } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { TestModules } from '../../libs/test/test.module'
import { AllowanceService } from '../allowance/allowance.service'
import { SafenetSafeEntity } from '../persistence/entity/safenet-safe.entity'
import {
  AccountNotFoundException,
  GuaranteeAlreadyActiveException,
  GuaranteeNotFoundException
} from '../persistence/persistence.error'
import { SafeNotEligibleForBetaAccessError, StorageProofMismatchError } from './account.error'
import { AccountEventsListener } from './account.events-listener'
import { AccountModule } from './account.module'
import { AccountService, DEFAULT_GUARANTEE_DISABLED_AFTER } from './account.service'
import {
  makeChangedGuardEvent,
  makeGuaranteeInstalledEvent,
  makeGuaranteeUninstalledEvent,
  makeGuaranteeUnregisteredEvent
} from './account.test.utils'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_ADDR2 = '0x496a3Fc15209350487F7136b7c3c163F9204eE70'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const GUARANTEE_ADDR = '0x865544E0599589ba604b0449858695937D571383'
const OWNER_1 = '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
const USDC_ADDRESS = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'

describe('AccountEventsListener', () => {
  let accountEventsListener: AccountEventsListener
  let accountService: AccountService
  let allowanceService: AllowanceService
  let safeRepository: Repository<SafenetSafeEntity>
  let safeTransactionService: SafeTransactionService
  let ethereumService: EthereumService
  let configService: ConfigService
  let settlementEngines: Record<number, SmartContractConfig>
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, AccountModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    accountEventsListener = app.get<AccountEventsListener>(AccountEventsListener)
    accountService = app.get<AccountService>(AccountService)
    allowanceService = app.get<AllowanceService>(AllowanceService)
    safeRepository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumService = app.get<EthereumService>(EthereumService)
    configService = app.get<ConfigService>(ConfigService)
    settlementEngines = configService.getOrThrow('settlement_engine')
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  const mockStorageProof = (
    chainId: number,
    safeAddress: Address,
    guard: Address,
    settlementEngine: Address,
    expectedStorageProof: Hex = '0x05f88176299e17ebd5b5e21dc7ecd4a7a309fb2ba905f425bc0ff0765f77e99b'
  ) => {
    jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce({
      chainId,
      address: safeAddress,
      owners: [OWNER_1],
      nonce: 0,
      threshold: 1,
      version: '1.4.1+L2',
      guard,
      fallbackHandler: zeroAddress,
      modules: [settlementEngine],
      singleton: '0x29fcb43b46531bca003ddc8fcb67ffe91900c762'
    })
    jest.spyOn(ethereumService, 'getStorageProof').mockResolvedValueOnce(expectedStorageProof)
  }

  const mockLoadAllowancesSpenders = (chainId: number, safe: Address, spender = generateAccount().address) => {
    const allowances = [
      {
        chainId,
        safe,
        token: USDC_ADDRESS,
        spender
      }
    ]
    jest.spyOn(allowanceService, 'loadPastAllowancesSpenders').mockResolvedValueOnce(allowances)
  }

  describe('register/unregister a Safenet-enabled Safe', () => {
    it('should register sucessfully a Safenet-enabled Safe without guarantees', async () => {
      const spender = generateAccount().address

      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR, spender)
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Assert the account
      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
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

      // Assert the allowances
      const allowanceSpenders = await allowanceService.getAllowanceSpendersByChainIdAndSafeAndToken(
        CHAIN_ID_SEPOLIA,
        SAFE_ADDR,
        USDC_ADDRESS
      )
      expect(allowanceSpenders.length).toBe(1)
      expect(allowanceSpenders).toMatchObject([
        {
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          token: USDC_ADDRESS,
          spender
        }
      ])
    })

    it('should do nothing if the Safe is already registered', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)

      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(event)

      // Try to register the same Safe again
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(event)

      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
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

    it('should unregister a Safenet-enabled Safe', async () => {
      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Unregister Safe
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, zeroAddress))

      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [],
        guarantees: []
      })

      const safe = await safeRepository.findOneBy({ address: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toMatchObject({ chainId: CHAIN_ID_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR, active: false })
    })

    it('should do nothing if the Safe is not registered', async () => {
      // Try to unregister a Safe that is not registered
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, zeroAddress))

      const safe = await safeRepository.findOneBy({ address: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toBeNull()
      await expect(accountService.getAccountByHandle(SAFE_ADDR)).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail if the storage proof does not match', async () => {
      // Register Safe and set an invalid storage proof
      mockStorageProof(
        CHAIN_ID_SEPOLIA,
        SAFE_ADDR,
        GUARD_ADDR,
        settlementEngines[CHAIN_ID_SEPOLIA].address,
        '0x1122334455667788990011223344556677889900'
      )
      await expect(accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))).rejects.toThrow(
        StorageProofMismatchError
      )
    })

    it('should fail if the Safe is not eligible for the beta access list', async () => {
      // Mock config service to enable beta access list
      jest.spyOn(configService, 'getOrThrow').mockReturnValue({ enabled: true, owners: [] })

      // Mock storage proof (to mock SafeTransactionService.loadSafe)
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)

      // Try to register the Safe
      await expect(accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))).rejects.toThrow(
        SafeNotEligibleForBetaAccessError
      )
    })
  })

  describe('install/uninstall/unregister Guarantees on a Safenet account', () => {
    const blockTime1 = BigInt(1704067200) // 2024-01-01
    const blockTime2 = BigInt(1706745600) // 2024-02-01

    it('should fail if the account is not registered', async () => {
      // Try to install guarantee without account
      await expect(
        accountEventsListener.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail if the Guarantee is already active at the block time', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountEventsListener.onGuaranteeInstalled(
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)
      )

      // Try to install the same guarantee again
      await expect(
        accountEventsListener.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime2))
      ).rejects.toThrow(GuaranteeAlreadyActiveException)
    })

    it('should install a Guarantee on a Safenet-enabled Safe', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountEventsListener.onGuaranteeInstalled(
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)
      )

      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          }
        ],
        guarantees: [
          {
            guarantee: GUARANTEE_ADDR,
            activeAfter: new Date(Number(blockTime1) * 1000),
            inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER
          }
        ]
      })
    })

    it('should fail to uninstall a Guarantee if the account is not registered', async () => {
      // Try to uninstall guarantee without account
      await expect(
        accountEventsListener.onGuaranteeUninstalled(
          makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)
        )
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail to uninstall a Guarantee if the guarantee is not installed', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Try to uninstall guarantee without installing it first
      await expect(
        accountEventsListener.onGuaranteeUninstalled(
          makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)
        )
      ).rejects.toThrow(GuaranteeNotFoundException)
    })

    it('should uninstall a Guarantee on a Safenet-enabled Safe and check the guarantee active state at different times', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      await accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountEventsListener.onGuaranteeInstalled(
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)
      )

      // Uninstall guarantee
      await accountEventsListener.onGuaranteeUninstalled(
        makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime2)
      )

      // Check the account
      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          }
        ],
        guarantees: [
          {
            guarantee: GUARANTEE_ADDR,
            activeAfter: new Date(Number(blockTime1) * 1000),
            inactiveAfter: new Date(Number(blockTime2) * 1000)
          }
        ]
      })
    })

    it('should deactivate all guarantee records for all accounts after a guarantee is unregistered', async () => {
      // Create 2 accounts
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR2, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      mockLoadAllowancesSpenders(CHAIN_ID_SEPOLIA, SAFE_ADDR2)
      await Promise.all([
        accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)),
        accountEventsListener.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR2, GUARD_ADDR))
      ])
      // Install guarantee
      await Promise.all([
        accountEventsListener.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)),
        accountEventsListener.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR2, GUARANTEE_ADDR, blockTime1))
      ])

      // Unregister guarantee
      const unregisteredFrom = blockTime2 + BigInt(1 * 24 * 60 * 60)
      await accountEventsListener.onGuaranteeUnregistered(
        makeGuaranteeUnregisteredEvent(GUARANTEE_ADDR, unregisteredFrom, blockTime2)
      )

      // Check the account 1
      expect(await accountService.getAccountByHandle(SAFE_ADDR)).toEqual({
        handle: SAFE_ADDR,
        safes: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          }
        ],
        guarantees: [
          {
            guarantee: GUARANTEE_ADDR,
            activeAfter: new Date(Number(blockTime1) * 1000),
            inactiveAfter: new Date(Number(unregisteredFrom) * 1000)
          }
        ]
      })

      // Check the account 2
      expect(await accountService.getAccountByHandle(SAFE_ADDR2)).toEqual({
        handle: SAFE_ADDR2,
        safes: [
          {
            chainId: CHAIN_ID_SEPOLIA,
            address: SAFE_ADDR2,
            guard: GUARD_ADDR
          }
        ],
        guarantees: [
          {
            guarantee: GUARANTEE_ADDR,
            activeAfter: new Date(Number(blockTime1) * 1000),
            inactiveAfter: new Date(Number(unregisteredFrom) * 1000)
          }
        ]
      })
    })
  })
})
