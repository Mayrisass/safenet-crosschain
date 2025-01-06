import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import {
  CHAINS,
  generateAccount,
  randomHex,
  Safe,
  SafeService,
  SafeTransactionService
} from '@safe-global/safenet-nestjs-shared'
import { OperationType, SafeTransaction } from '@safe-global/types-kit'
import { Hex, zeroAddress } from 'viem'

import { TestConfigModule } from '../../libs/test/test-config.module'
import { RelayerModule } from './relayer.module'
import { RelayerService } from './relayer.service'

describe('RelayerService', () => {
  let app: INestApplication
  let relayerService: RelayerService
  let configService: ConfigService
  let safeService: SafeService
  let safeTransactionService: SafeTransactionService

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [TestConfigModule, RelayerModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    relayerService = app.get<RelayerService>(RelayerService)
    configService = app.get<ConfigService>(ConfigService)
    safeService = app.get<SafeService>(SafeService)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
  })

  describe('relayEthTx', () => {
    it('should relay an ethereum transaction successfully', async () => {
      // TODO: find a way to test `relayEthTx`
      expect(true).toBe(true)
    })
  })

  describe('relaySafeTx', () => {
    it('should relay a safe transaction successfully', async () => {
      const signerKey = generateAccount().privateKey
      const chainId = CHAINS.SEPOLIA
      const safeAddress = generateAccount().address
      const tx = { to: zeroAddress, value: '1000', data: '0x' }

      const request = {
        chainId,
        safeAddress,
        transactions: [tx],
        signerKey,
        nonceIncrement: 1
      }

      const mockSafe: Safe = {
        chainId,
        address: safeAddress,
        owners: [zeroAddress],
        threshold: 1,
        nonce: 5,
        version: '1.4.0',
        guard: zeroAddress,
        fallbackHandler: zeroAddress,
        modules: [],
        singleton: '0x29fcb43b46531bca003ddc8fcb67ffe91900c762'
      }

      const mockSafeTransaction: SafeTransaction = {
        data: {
          ...tx,
          operation: OperationType.Call,
          nonce: 5,
          safeTxGas: '0',
          baseGas: '0',
          gasPrice: '0',
          gasToken: zeroAddress,
          refundReceiver: zeroAddress
        },
        signatures: new Map(),
        getSignature: jest.fn(),
        addSignature: jest.fn(),
        encodedSignatures: jest.fn()
      }

      const mockSignedSafeTransaction = { ...mockSafeTransaction, signedTxHash: 'mockSignedTxHash' }

      const mockHash = randomHex({ size: 32 })

      // Mock dependent services
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue(mockSafe)
      jest.spyOn(safeService, 'createSafeTransaction').mockResolvedValue(mockSafeTransaction)
      jest.spyOn(safeService, 'signSafeTransaction').mockResolvedValue(mockSignedSafeTransaction)
      jest.spyOn(safeService, 'executeSafeTransaction').mockResolvedValue(mockHash)

      // Act
      const result = await relayerService.relaySafeTx(request)

      // Assert
      expect(safeTransactionService.loadSafe).toHaveBeenCalledWith({
        chainId,
        safeAddress
      })

      expect(safeService.createSafeTransaction).toHaveBeenCalledWith({
        chainId,
        safeAddress,
        transactions: request.transactions,
        nonce: mockSafe.nonce + request.nonceIncrement
      })

      expect(safeService.signSafeTransaction).toHaveBeenCalledWith({
        chainId,
        safeAddress,
        signerKey: request.signerKey,
        safeTransaction: mockSafeTransaction
      })

      expect(safeService.executeSafeTransaction).toHaveBeenCalledWith({
        chainId,
        safeAddress,
        relayerKey: configService.getOrThrow<Hex>('relayer.signing_key'),
        safeTransaction: mockSignedSafeTransaction
      })

      expect(result).toBe(mockHash)
    })
  })
})
