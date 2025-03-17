import { GelatoRelay } from '@gelatonetwork/relay-sdk-viem'
import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { OperationType } from '@safe-global/types-kit'
import { SafeTransaction } from '@safe-global/types-kit'
import { zeroAddress } from 'viem'

import { CHAINS } from '../constants'
import { SafeService } from '../safe/safe.service'
import { Safe } from '../safe/safe.type'
import { generateAccount, randomHex } from '../test/test.utils'
import { RELAYER_MODE, RelayerModule } from './relayer.module'
import { RelayerService } from './relayer.service'

const GELATO_API_KEY = '_GELETA_API_KEY_'
const TASK_ID = '_TASK_ID_'

describe('RelayerServiceGelato', () => {
  let app: INestApplication
  let relayerService: RelayerService
  let safeService: SafeService
  let relayMock: jest.Mocked<GelatoRelay>

  beforeEach(async () => {
    relayMock = createMock<GelatoRelay>({
      sponsoredCall: jest.fn().mockResolvedValue({
        taskId: TASK_ID
      })
    })

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        RelayerModule.forRootAsync({
          useFactory: () => ({ mode: RELAYER_MODE.GELATO, gelato_api_key: GELATO_API_KEY })
        })
      ]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    relayerService = app.get<RelayerService>(RelayerService)
    safeService = app.get<SafeService>(SafeService)
    relayerService['relayer'] = relayMock
  })

  describe('Module instantiation', () => {
    it('should instantiate the module successfully', async () => {
      expect(relayerService).toBeDefined()
      expect(safeService).toBeDefined()
      expect(relayerService.mode).toBe(RELAYER_MODE.GELATO)
    })
  })

  describe('relayEthTx', () => {
    it('should relay an ethereum transaction successfully', async () => {
      const { chainId, to, value, data } = {
        chainId: 1,
        to: generateAccount().address,
        value: 0n,
        data: randomHex()
      }

      const result = await relayerService.relayEthTx({ chainId, to, value, data })

      expect(result).toBe(TASK_ID)
      expect(relayMock.sponsoredCall).toHaveBeenCalledWith(
        { chainId: BigInt(chainId), target: to, data },
        GELATO_API_KEY
      )
    })
  })

  describe('relaySafeTx', () => {
    it('should relay a Safe transaction successfully', async () => {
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
      const mockSafeTxData = randomHex({ size: 32 })

      // Mock dependent services
      jest.spyOn(safeService, 'loadSafe').mockResolvedValue(mockSafe)
      jest.spyOn(safeService, 'createSafeTransaction').mockResolvedValue(mockSafeTransaction)
      jest.spyOn(safeService, 'signSafeTransaction').mockResolvedValue(mockSignedSafeTransaction)
      jest.spyOn(safeService, 'encodeSafeTransactionData').mockResolvedValue(mockSafeTxData)

      // Act
      const result = await relayerService.relaySafeTx(request)

      // Assert
      expect(safeService.loadSafe).toHaveBeenCalledWith({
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

      expect(result).toBe(TASK_ID)
      expect(relayMock.sponsoredCall).toHaveBeenCalledWith(
        { chainId: BigInt(chainId), target: safeAddress, data: mockSafeTxData },
        GELATO_API_KEY
      )
    })
  })
})
