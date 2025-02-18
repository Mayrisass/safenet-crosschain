import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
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
  waitForJobToComplete,
  RelayerService,
  SafenetSetupAbi
} from '@safe-global/safenet-nestjs-shared'
import { OperationType } from '@safe-global/types-kit'
import { encodeFunctionData, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { SafeNotEligibleForBetaAccessError } from './account.error'
import { AccountModule } from './account.module'
import { AccountService, SafeProxyFactoryAbi } from './account.service'

describe('AccountService', () => {
  let accountService: AccountService
  let relayerService: RelayerService
  let safeService: SafeService
  let configService: ConfigService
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
    safeService = app.get<SafeService>(SafeService)
    relayerService = app.get<RelayerService>(RelayerService)
    configService = app.get<ConfigService>(ConfigService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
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

    it('should throw if the Safe is not eligible for the beta access list', async () => {
      jest.spyOn(safeService, 'predictSafeAddress').mockResolvedValue(generateAccount().address)
      jest.spyOn(configService, 'getOrThrow').mockReturnValue({ enabled: true, owners: [] })

      await expect(
        accountService.addSafeToDeploymentQueue({
          account: { owners: [generateAccount().address], threshold: 1 },
          saltNonce: Date.now().toString()
        })
      ).rejects.toThrow(SafeNotEligibleForBetaAccessError)
    })

    it('should dry run the deployment of a new Safe and return its address', async () => {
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

      const { safeAddress, masterCopy, factoryAddress, jobs } = await accountService.addSafeToDeploymentQueue(
        {
          account: {
            owners: [owner],
            threshold: 1
          },
          saltNonce
        },
        {
          dryRun: true // DRY RUN MODE
        }
      )

      expect(masterCopy).toEqual(masterCopyAddress)
      expect(factoryAddress).toEqual(proxyFactoryAddress)
      expect(safeAddress).toEqual(mockPredictedSafeAddress)
      expect(jobs).toEqual([])
      expect(relayerService.relayEthTx).not.toHaveBeenCalled()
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
            functionName: 'optIn',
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

  describe('isSafeEligibleForBetaAccess', () => {
    it('should return true if the beta access list is disabled', async () => {
      jest.spyOn(configService, 'getOrThrow').mockReturnValue({ enabled: false, owners: [] })
      const isEligible = accountService.isSafeEligibleForBetaAccess([generateAccount().address])
      expect(isEligible).toBe(true)
    })

    it('should return true if the Safe is eligible for the beta access list', async () => {
      const owner = generateAccount().address
      jest.spyOn(configService, 'getOrThrow').mockReturnValue({ enabled: true, owners: [owner] })

      const isEligible = accountService.isSafeEligibleForBetaAccess([owner])
      expect(isEligible).toBe(true)
    })

    it('should return false if the Safe is not eligible for the beta access list', async () => {
      jest.spyOn(configService, 'getOrThrow').mockReturnValue({ enabled: true, owners: [zeroAddress] })

      const isEligible = accountService.isSafeEligibleForBetaAccess([generateAccount().address])
      expect(isEligible).toBe(false)
    })
  })
})
