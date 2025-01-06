import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { CHAINS, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'
import { Address, Hex, padHex, zeroAddress } from 'viem'

import { EthereumService, Event } from '../../libs/ethereum/ethereum.service'
import { TestDbModule } from '../../libs/test/test-db.module'
import { SafenetSafeEntity } from '../persistence/entity/safenet-safe.entity'
import {
  AccountNotFoundException,
  GuaranteeAlreadyActiveException,
  GuaranteeNotFoundException
} from '../persistence/persistence.error'
import { StorageProofMismatchError } from './account.error'
import { AccountModule } from './account.module'
import { AccountService, DEFAULT_GUARANTEE_DISABLED_AFTER, GuaranteeEngineAbi } from './account.service'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_ADDR2 = '0x496a3Fc15209350487F7136b7c3c163F9204eE70'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const GUARANTEE_ADDR = '0x865544E0599589ba604b0449858695937D571383'
const OWNER_1 = '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'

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
  }) as Event

export const makeGuaranteeInstalledEvent = (senderAddress: Address, guaranteeAddress: Address) =>
  ({
    eventName: 'GuaranteeInstalled',
    address: zeroAddress, //guaranteeEngineeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(senderAddress as Hex, { size: 32 }), padHex(guaranteeAddress as Hex, { size: 32 })],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      account: senderAddress,
      guarantee: guaranteeAddress
    }
  }) as Event<typeof GuaranteeEngineAbi, 'GuaranteeInstalled'>

const makeGuaranteeUninstalledEvent = (senderAddress: Address, guaranteeAddress: Address) =>
  ({
    eventName: 'GuaranteeUninstalled',
    address: zeroAddress, //guaranteeEngineeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(senderAddress as Hex, { size: 32 }), padHex(guaranteeAddress as Hex, { size: 32 })],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      account: senderAddress,
      guarantee: guaranteeAddress
    }
  }) as Event<typeof GuaranteeEngineAbi, 'GuaranteeUninstalled'>

const makeGuaranteeUnregisteredEvent = (guaranteeAddress: Address, unregisteredFrom: bigint) =>
  ({
    eventName: 'GuaranteeUnregistered',
    address: zeroAddress, //guaranteeEngineeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(guaranteeAddress as Hex, { size: 32 }), padHex(unregisteredFrom.toString(16) as Hex, { size: 32 })],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      guarantee: guaranteeAddress,
      unregisteredFrom
    }
  }) as Event<typeof GuaranteeEngineAbi, 'GuaranteeUnregistered'>

describe('AccountService', () => {
  let accountService: AccountService
  let safeRepository: Repository<SafenetSafeEntity>
  let safeTransactionService: SafeTransactionService
  let ethereumService: EthereumService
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
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumService = app.get<EthereumService>(EthereumService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  const mockStorageProof = (
    chainId: number,
    safeAddress: Address,
    guard: Address,
    expectedStorageProof: Hex = '0x56b596f01a3eb154c03fd301de5a452cd9a53df5c3547630a5934f4d5d6deedc'
  ) => {
    jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce({
      chainId,
      address: safeAddress,
      owners: [OWNER_1],
      nonce: 0,
      threshold: 1,
      version: '1.4.1-L2',
      guard,
      fallbackHandler: zeroAddress,
      modules: [],
      singleton: '0x29fcb43b46531bca003ddc8fcb67ffe91900c762'
    })
    jest.spyOn(ethereumService, 'getStorageProof').mockResolvedValueOnce(expectedStorageProof)
  }

  describe('register/unregister a Safenet-enabled Safe', () => {
    it('should register sucessfully a Safenet-enabled Safe without guarantees', async () => {
      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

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

    it('should do nothing if the Safe is already registered', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)

      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, event)

      // Try to register the same Safe again
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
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
        guarantees: []
      })
    })

    it('should unregister a Safenet-enabled Safe', async () => {
      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Unregister Safe
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, zeroAddress))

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
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, zeroAddress))

      const safe = await safeRepository.findOneBy({ address: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toBeNull()
      await expect(accountService.getAccountByHandle(SAFE_ADDR)).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail if the storage proof does not match', async () => {
      // Register Safe and set an invalid storage proof
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, '0x1122334455667788990011223344556677889900')
      await expect(
        accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))
      ).rejects.toThrow(StorageProofMismatchError)
    })
  })

  describe('install/uninstall/unregister Guarantees on a Safenet account', () => {
    const blockTime1 = new Date('2024-01-01')
    const blockTime2 = new Date('2024-02-01')

    it('should fail if the account is not registered', async () => {
      // Try to install guarantee without account
      await expect(
        accountService.onGuaranteeInstalled(CHAIN_ID_SEPOLIA, makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR))
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail if the Guarantee is already active at the block time', async () => {
      // Current block
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime1)

      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountService.onGuaranteeInstalled(
        CHAIN_ID_SEPOLIA,
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)
      )

      // Future block
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime2)

      // Try to install the same guarantee again
      await expect(
        accountService.onGuaranteeInstalled(CHAIN_ID_SEPOLIA, makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR))
      ).rejects.toThrow(GuaranteeAlreadyActiveException)
    })

    it('should install a Guarantee on a Safenet-enabled Safe', async () => {
      // Current block
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime1)

      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountService.onGuaranteeInstalled(
        CHAIN_ID_SEPOLIA,
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)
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
            activeAfter: blockTime1,
            inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER
          }
        ]
      })
    })

    it('should fail to uninstall a Guarantee if the account is not registered', async () => {
      // Try to uninstall guarantee without account
      await expect(
        accountService.onGuaranteeUninstalled(
          CHAIN_ID_SEPOLIA,
          makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)
        )
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail to uninstall a Guarantee if the guarantee is not installed', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Try to uninstall guarantee without installing it first
      await expect(
        accountService.onGuaranteeUninstalled(
          CHAIN_ID_SEPOLIA,
          makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)
        )
      ).rejects.toThrow(GuaranteeNotFoundException)
    })

    it('should uninstall a Guarantee on a Safenet-enabled Safe and check the guarantee active state at different times', async () => {
      // Current block
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime1)

      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      await accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountService.onGuaranteeInstalled(
        CHAIN_ID_SEPOLIA,
        makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)
      )

      // Future block
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime2)

      // Uninstall guarantee
      await accountService.onGuaranteeUninstalled(
        CHAIN_ID_SEPOLIA,
        makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)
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
            activeAfter: blockTime1,
            inactiveAfter: blockTime2
          }
        ]
      })
    })

    it('should deactivate all guarantee records for all accounts after a guarantee is unregistered', async () => {
      // Create 2 accounts
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR)
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR2, GUARD_ADDR)
      await Promise.all([
        accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)),
        accountService.onChangedGuard(CHAIN_ID_SEPOLIA, makeChangedGuardEvent(SAFE_ADDR2, GUARD_ADDR))
      ])
      // Install guarantee
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime1)
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime1)
      await Promise.all([
        accountService.onGuaranteeInstalled(CHAIN_ID_SEPOLIA, makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR)),
        accountService.onGuaranteeInstalled(CHAIN_ID_SEPOLIA, makeGuaranteeInstalledEvent(SAFE_ADDR2, GUARANTEE_ADDR))
      ])

      // Unregister guarantee
      jest.spyOn(ethereumService, 'getBlockTime').mockResolvedValueOnce(blockTime2)
      const unregisteredFrom = BigInt(Math.floor(blockTime2.getTime() / 1000) + +1 * 24 * 60 * 60)
      await accountService.onGuaranteeUnregistered(
        CHAIN_ID_SEPOLIA,
        makeGuaranteeUnregisteredEvent(GUARANTEE_ADDR, unregisteredFrom)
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
            activeAfter: blockTime1,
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
            activeAfter: blockTime1,
            inactiveAfter: new Date(Number(unregisteredFrom) * 1000)
          }
        ]
      })
    })
  })
})
