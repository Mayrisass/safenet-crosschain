import { Test, TestingModule } from '@nestjs/testing'
import { SafeService } from '../../libs/safe/safe.service'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { RelayerService } from './relayer.service'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { createMock } from '@golevelup/ts-jest'
import { CHAIN_ID_SEPOLIA, generateAccount, randomHex } from '../../libs/test/test.utils'
import { Hex, zeroAddress } from 'viem'
import { OperationType, SafeTransaction } from '@safe-global/safe-core-sdk-types'
import { ConfigService } from '@nestjs/config'

describe('RelayerService', () => {
  let relayerService: RelayerService
  let configService: ConfigService
  let safeService: SafeService
  let safeTransactionService: SafeTransactionService

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [TestConfigModule],
      providers: [RelayerService]
    })
      .useMocker(createMock)
      .compile()

    relayerService = moduleFixture.get<RelayerService>(RelayerService)
    configService = moduleFixture.get<ConfigService>(ConfigService)
    safeService = moduleFixture.get<SafeService>(SafeService)
    safeTransactionService = moduleFixture.get<SafeTransactionService>(SafeTransactionService)
  })

  it('should relay a transaction successfully', async () => {
    const signerKey = generateAccount().privateKey
    const chainId = CHAIN_ID_SEPOLIA
    const safeAddress = generateAccount().address
    const tx = { to: zeroAddress, value: '1000', data: '0x' }

    const request = {
      chainId,
      safeAddress,
      transactions: [tx],
      signerKey,
      nonceIncrement: 1
    }

    const mockSafe = {
      chainId,
      address: safeAddress,
      owners: [zeroAddress],
      threshold: 1,
      nonce: 5,
      version: '1.4.0',
      guard: zeroAddress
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
    const result = await relayerService.relay(request)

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
