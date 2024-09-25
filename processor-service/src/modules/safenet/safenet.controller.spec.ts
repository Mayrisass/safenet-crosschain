import { Test, TestingModule } from '@nestjs/testing'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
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
import { SUPPORTED_SOURCE_CHAINS } from '../../libs/config/config.static'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetScheduler } from './safenet.scheduler'

const CHAIN_ID = SUPPORTED_SOURCE_CHAINS.SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const SAFE = {
  chainId: CHAIN_ID,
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
        // Stub services
        {
          provide: EthereumERC20Service,
          useValue: {}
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
  })

  describe('register a Safenet-enabled Safe', () => {
    it('should fail if the Safe does not exist or is not deployed - NotDeployedError', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockRejectedValueOnce(new SafeNotDeployedError(1, SAFE_ADDR))
      await expect(safenetController.register({ chainId: CHAIN_ID, safe: SAFE_ADDR })).rejects.toThrow(
        SafeNotDeployedError
      )
    })

    it('should fail if Safenet is not enabled on the Safe (no guard) - NoGuardError', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })
      await expect(safenetController.register({ chainId: CHAIN_ID, safe: SAFE_ADDR })).rejects.toThrow(NoGuardError)
    })

    it('should fail if the Safe is already registered - AlreadyRegisteredError', async () => {
      await safenetController.register({ chainId: CHAIN_ID, safe: SAFE_ADDR })
      await expect(safenetController.register({ chainId: CHAIN_ID, safe: SAFE_ADDR })).rejects.toThrow(
        SafeAlreadyExistException
      )
    })

    it('should fail if the Safe is not found - SafeNotFoundException', async () => {
      await expect(safenetController.get(CHAIN_ID, 'invalid')).rejects.toThrow(SafeNotFoundException)
    })

    it('should register sucessfully a Safenet-enabled Safe', async () => {
      expect(await safenetController.register({ chainId: CHAIN_ID, safe: SAFE_ADDR })).toEqual({
        chainId: CHAIN_ID,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR
      })

      expect(await safenetController.get(CHAIN_ID, SAFE_ADDR)).toEqual({
        chainId: CHAIN_ID,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR
      })
    })
  })
})
