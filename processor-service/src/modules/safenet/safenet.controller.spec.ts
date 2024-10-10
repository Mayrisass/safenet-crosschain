import { Test, TestingModule } from '@nestjs/testing'
import { CHAIN_ID_BASE_SEPOLIA, CHAIN_ID_SEPOLIA, TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { SafenetController } from './safenet.controller'
import { SafenetService } from './safenet.service'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { TypeOrmModule } from '@nestjs/typeorm'
import { PersistenceModule } from '../persistence/persistence.module'
import { NoGuardError } from './safenet.error'
import { SafeAlreadyExistException, SafeNotFoundException } from '../persistence/persistence.error'
import { SafeNotDeployedError } from '../../libs/safe/safe.error'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetScheduler } from './safenet.scheduler'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const SAFE = {
  chainId: CHAIN_ID_SEPOLIA,
  address: SAFE_ADDR,
  owners: ['0x0000000000000000000000000000000000000001'],
  threshold: 1,
  nonce: 0,
  version: '1.3.0',
  guard: GUARD_ADDR
}

describe('SafenetController', () => {
  let safenetController: SafenetController
  let safeTransactionService: SafeTransactionService
  let transactionPersistence: TransactionPersistence
  let ethereumERC20Service: EthereumERC20Service
  let configService: ConfigService

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetTransactionEntity]),
        PersistenceModule // TODO: Should be mocked in theory...
      ],
      controllers: [SafenetController],
      providers: [
        SafenetService,
        SafenetScheduler,
        SafenetMultisigTxParser,
        // Stub services
        {
          provide: EthereumERC20Service,
          useValue: {
            getToken: ({ token }) => ({
              address: token,
              name: 'USDC',
              symbol: 'USDC',
              decimals: 6
            }),
            getBalance: ({}) => 1000000000n // 1000.000000 USDC
          }
        },
        {
          provide: SafeService,
          useValue: {}
        },
        {
          provide: SafeTransactionService,
          useValue: {
            loadSafe: () => SAFE
          }
        }
      ]
    }).compile()

    safenetController = app.get<SafenetController>(SafenetController)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
    configService = app.get<ConfigService>(ConfigService)
  })

  describe('safenet config', () => {
    it('should return the safenet config according to the global config', async () => {
      const result = await safenetController.getConfig()
      expect(result).toEqual({
        chains: configService.get('chains'),
        guards: configService.get('guards'),
        tokens: configService.get('tokens'),
        processors: configService.get('processors.safes')
      })
    })
  })

  describe('register a Safenet-enabled Safe', () => {
    it('should fail if the Safe does not exist or is not deployed - NotDeployedError', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockRejectedValueOnce(new SafeNotDeployedError(1, SAFE_ADDR))
      await expect(safenetController.register({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR })).rejects.toThrow(
        SafeNotDeployedError
      )
    })

    it('should fail if Safenet is not enabled on the Safe (no guard) - NoGuardError', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })
      await expect(safenetController.register({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR })).rejects.toThrow(
        NoGuardError
      )
    })

    it('should fail if the Safe is already registered - AlreadyRegisteredError', async () => {
      await safenetController.register({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR })
      await expect(safenetController.register({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR })).rejects.toThrow(
        SafeAlreadyExistException
      )
    })

    it('should fail if the Safe is not found - SafeNotFoundException', async () => {
      await expect(safenetController.get(CHAIN_ID_SEPOLIA, 'invalid')).rejects.toThrow(SafeNotFoundException)
    })

    it('should register sucessfully a Safenet-enabled Safe', async () => {
      expect(await safenetController.register({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR })).toEqual({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR
      })

      expect(await safenetController.get(CHAIN_ID_SEPOLIA, SAFE_ADDR)).toEqual({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR
      })
    })
  })

  describe('return a Safenet Balance', () => {
    it('should fail if the Safe is not deployed', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockRejectedValueOnce(new SafeNotDeployedError(1, SAFE_ADDR))
      await expect(safenetController.balances(CHAIN_ID_BASE_SEPOLIA, SAFE_ADDR)).rejects.toThrow(SafeNotDeployedError)
    })

    it('should fail if the Safe has not enabled Safenet', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })
      await expect(safenetController.balances(CHAIN_ID_BASE_SEPOLIA, SAFE_ADDR)).rejects.toThrow(NoGuardError)
    })

    it('should return a Safenet Balance (same chain)', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance)
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance)
      const balance = await safenetController.balances(CHAIN_ID_SEPOLIA, SAFE_ADDR)
      expect(balance.USDC).toBe(1000000000n)
    })

    it('should return a Safenet Balance', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance)
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance)
      const balance = await safenetController.balances(CHAIN_ID_BASE_SEPOLIA, SAFE_ADDR)
      expect(balance.USDC).toBe(1000000000n + 1000000n)
    })

    it('should return a Safenet Balance including processing safenet txs amount', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance)
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance)
      jest.spyOn(transactionPersistence, 'getProcessingBySafeAndToken').mockResolvedValue([
        {
          safe: SAFE_ADDR,
          srcChainId: 11155111,
          destChainId: 84532,
          safeTxHash: '0x6a7e66f946889cffaa36420aed30dc32e9de7245a811532b0ac34217ef6ecea6',
          to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
          value: 0n,
          data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
          operation: '0',
          safeTxGas: 0n,
          baseGas: 0n,
          gasPrice: 0n,
          gasToken: '0x0000000000000000000000000000000000000000',
          refundReceiver: '0x0000000000000000000000000000000000000000',
          signatures: '0x111222333',
          fundsReqToken: 'USDC',
          fundsReqAmount: 1000n,
          id: 'a7a1db9e-bdc6-4010-80af-67c73a37776c',
          createdAt: new Date(),
          updatedAt: new Date(),
          processor: '0xe126b356879d351A97FC6fb93fcb49A7F0e43675',
          executionHash: '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122',
          status: 'PROCESSING'
        }
      ])
      const balance = await safenetController.balances(CHAIN_ID_BASE_SEPOLIA, SAFE_ADDR)
      expect(balance.USDC).toBe(1000000000n + 1000000n - 1000n)
    })
  })
})
