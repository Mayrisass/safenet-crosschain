import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { encodeMultiSendData } from '@safe-global/protocol-kit'
import {
  getCompatibilityFallbackHandlerDeployments,
  getMultiSendDeployments,
  getProxyFactoryDeployments,
  getSafeL2SingletonDeployments,
  getSafeSingletonDeployments,
  getSafeToL2SetupDeployments
} from '@safe-global/safe-deployments'
import {
  AccountDeploymentError,
  CHAINS,
  generateAccount,
  randomHex,
  SAFE_VERSION,
  SafeService,
  SafeTransactionService,
  Event,
  EthereumService,
  waitForJobToComplete
} from '@safe-global/safenet-nestjs-shared'
import { OperationType } from '@safe-global/types-kit'
import { SmartContractConfig } from 'src/libs/config/config.schema'
import { Repository } from 'typeorm'
import { Address, Block, encodeFunctionData, Hex, padHex, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { SafenetSafeEntity } from '../persistence/entity/safenet-safe.entity'
import {
  AccountNotFoundException,
  GuaranteeAlreadyActiveException,
  GuaranteeNotFoundException
} from '../persistence/persistence.error'
import { RelayerService } from '../relayer/relayer.service'
import { StorageProofMismatchError } from './account.error'
import { AccountModule } from './account.module'
import {
  AccountService,
  DEFAULT_GUARANTEE_DISABLED_AFTER,
  GuaranteeEngineAbi,
  SafenetSetupAbi,
  SafeProxyFactoryAbi
} from './account.service'
import { makeGuaranteeInstalledEvent } from './account.test.utils'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_ADDR2 = '0x496a3Fc15209350487F7136b7c3c163F9204eE70'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const GUARANTEE_ADDR = '0x865544E0599589ba604b0449858695937D571383'
const OWNER_1 = '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'

const makeChangedGuardEvent = (safeAddress: Address, guardAddress: Address) =>
  ({
    chainId: CHAIN_ID_SEPOLIA,
    eventName: 'ChangedGuard',
    address: safeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(1710000000) }),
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

const makeGuaranteeUninstalledEvent = (senderAddress: Address, guaranteeAddress: Address, blockTime: bigint) =>
  ({
    chainId: CHAIN_ID_SEPOLIA,
    eventName: 'GuaranteeUninstalled',
    address: zeroAddress, //guaranteeEngineeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: blockTime }),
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

const makeGuaranteeUnregisteredEvent = (guaranteeAddress: Address, unregisteredFrom: bigint, blockTime: bigint) =>
  ({
    chainId: CHAIN_ID_SEPOLIA,
    eventName: 'GuaranteeUnregistered',
    address: zeroAddress, //guaranteeEngineeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: blockTime }),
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
  let configService: ConfigService
  let settlementEngines: Record<number, SmartContractConfig>
  let relayerService: RelayerService
  let safeService: SafeService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, AccountModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    accountService = app.get<AccountService>(AccountService)
    safeRepository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumService = app.get<EthereumService>(EthereumService)
    configService = app.get<ConfigService>(ConfigService)
    settlementEngines = configService.getOrThrow('settlement_engine')
    safeService = app.get<SafeService>(SafeService)
    relayerService = app.get<RelayerService>(RelayerService)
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

  describe('register/unregister a Safenet-enabled Safe', () => {
    it('should register sucessfully a Safenet-enabled Safe without guarantees', async () => {
      // Register Safe
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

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
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(event)

      // Try to register the same Safe again
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(event)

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
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Unregister Safe
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, zeroAddress))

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
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, zeroAddress))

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
      await expect(accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))).rejects.toThrow(
        StorageProofMismatchError
      )
    })
  })

  describe('install/uninstall/unregister Guarantees on a Safenet account', () => {
    const blockTime1 = BigInt(1704067200) // 2024-01-01
    const blockTime2 = BigInt(1706745600) // 2024-02-01

    it('should fail if the account is not registered', async () => {
      // Try to install guarantee without account
      await expect(
        accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail if the Guarantee is already active at the block time', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))

      // Try to install the same guarantee again
      await expect(
        accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime2))
      ).rejects.toThrow(GuaranteeAlreadyActiveException)
    })

    it('should install a Guarantee on a Safenet-enabled Safe', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))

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
        accountService.onGuaranteeUninstalled(makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))
      ).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail to uninstall a Guarantee if the guarantee is not installed', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Try to uninstall guarantee without installing it first
      await expect(
        accountService.onGuaranteeUninstalled(makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))
      ).rejects.toThrow(GuaranteeNotFoundException)
    })

    it('should uninstall a Guarantee on a Safenet-enabled Safe and check the guarantee active state at different times', async () => {
      // Create account
      mockStorageProof(CHAIN_ID_SEPOLIA, SAFE_ADDR, GUARD_ADDR, settlementEngines[CHAIN_ID_SEPOLIA].address)
      await accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR))

      // Install guarantee
      await accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1))

      // Uninstall guarantee
      await accountService.onGuaranteeUninstalled(makeGuaranteeUninstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime2))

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
      await Promise.all([
        accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)),
        accountService.onChangedGuard(makeChangedGuardEvent(SAFE_ADDR2, GUARD_ADDR))
      ])
      // Install guarantee
      await Promise.all([
        accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR, GUARANTEE_ADDR, blockTime1)),
        accountService.onGuaranteeInstalled(makeGuaranteeInstalledEvent(SAFE_ADDR2, GUARANTEE_ADDR, blockTime1))
      ])

      // Unregister guarantee
      const unregisteredFrom = blockTime2 + BigInt(1 * 24 * 60 * 60)
      await accountService.onGuaranteeUnregistered(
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
  describe('deploy Safe', () => {
    it('should throw if creating the deployment transaction is not possible', async () => {
      const saltNonce = Date.now().toString()
      const owner = generateAccount().address

      // Without mocking the safeService the deployment will fail
      expect(() =>
        accountService.addSafeToDeploymentQueue({
          account: {
            owners: [owner],
            threshold: 1
          },
          saltNonce
        })
      ).rejects.toThrow(AccountDeploymentError)
    })

    it('should deploy a new Safe and return its address', async () => {
      const saltNonce = Date.now().toString()
      const owner = generateAccount().address

      // TODO: As long as we have no actual deployed contract and RPC to test with, we can't test the actual transaction data and need to mock
      const mockPredictedSafeAddress = generateAccount().address

      const masterCopyAddress = getSafeSingletonDeployments({ version: SAFE_VERSION })!.deployments.canonical!.address

      jest.spyOn(safeService, 'predictSafeAddress').mockResolvedValue(mockPredictedSafeAddress)

      const mockDeploymentTxData = encodeFunctionData({
        abi: SafeProxyFactoryAbi,
        functionName: 'createProxyWithNonce',
        args: [masterCopyAddress, randomHex({ size: 32 }), BigInt(saltNonce)]
      })
      const proxyFactoryAddress = getProxyFactoryDeployments({ version: SAFE_VERSION })!.deployments.canonical!.address
      jest.spyOn(safeService, 'createDeploySafeTransaction').mockResolvedValue({
        to: proxyFactoryAddress,
        data: mockDeploymentTxData,
        value: '0'
      })

      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(randomHex({ size: 64 }))

      const { safeAddress, masterCopy, factoryAddress, jobs } = await accountService.addSafeToDeploymentQueue({
        account: {
          owners: [owner],
          threshold: 1
        },
        saltNonce
      })

      expect(masterCopy).toEqual(masterCopyAddress)
      expect(factoryAddress).toEqual(proxyFactoryAddress)

      expect(safeAddress).toEqual(mockPredictedSafeAddress)

      await Promise.all(jobs.map((job) => waitForJobToComplete(job)))

      // Should have been called for each configured test chain once
      expect(relayerService.relayEthTx).toHaveBeenCalledTimes(4)

      // Test for one chain that the configuration and call data is correct
      const expectedMultiSendData = encodeMultiSendData([
        {
          to: getSafeToL2SetupDeployments({ version: SAFE_VERSION })!.deployments.canonical!.address,
          value: '0',
          operation: OperationType.DelegateCall,
          data: encodeFunctionData({
            abi: getSafeToL2SetupDeployments({ version: SAFE_VERSION })!.abi,
            functionName: 'setupToL2',
            args: [getSafeL2SingletonDeployments({ version: SAFE_VERSION })!.deployments.canonical!.address]
          })
        },
        {
          to: '0x0000000000000000000000000000000000000069', // from env.test.yaml
          value: '0',
          operation: OperationType.DelegateCall,
          data: encodeFunctionData({
            abi: SafenetSetupAbi,
            functionName: 'optin',
            args: []
          })
        }
      ])

      expect(safeService.createDeploySafeTransaction).toHaveBeenCalledWith({
        chainId: CHAINS.SEPOLIA,
        safeAccountConfig: {
          owners: [owner],
          threshold: 1,
          to: getMultiSendDeployments({ version: SAFE_VERSION })!.deployments.canonical!.address,
          data: encodeFunctionData({
            abi: getMultiSendDeployments({ version: SAFE_VERSION })!.abi,
            functionName: 'multiSend',
            args: [expectedMultiSendData]
          }),
          fallbackHandler: getCompatibilityFallbackHandlerDeployments({ version: SAFE_VERSION })!.deployments.canonical!
            .address
        },
        saltNonce
      })
      expect(relayerService.relayEthTx).toHaveBeenCalledWith({
        chainId: CHAINS.SEPOLIA,
        to: proxyFactoryAddress,
        data: mockDeploymentTxData,
        value: 0n
      })
    })
  })
})
