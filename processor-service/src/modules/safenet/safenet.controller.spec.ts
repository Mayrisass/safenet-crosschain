import { Test, TestingModule } from '@nestjs/testing'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { SafenetController } from './safenet.controller'
import { SafenetService } from './safenet.service'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafenetTransactionEntity } from '../transaction/entity/safenet-transaction.entity'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ExecTransactionDTO } from './dto/exectransaction.dto'
import { TransactionModule } from '../transaction/transaction.module'
import {
  InsufficientAllowanceError,
  NoGuardError,
  ProcessorInsufficientBalanceError,
  UserInsufficientBalanceError
} from './safenet.error'

const INPUT: ExecTransactionDTO = {
  safe: '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE',
  srcChainId: 11155111,
  destChainId: 84532,
  to: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
  value: 0n,
  data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
  operation: '0',
  safeTxGas: 0n,
  baseGas: 0n,
  gasPrice: 0n,
  gasToken: '0x0000000000000000000000000000000000000000',
  refundReceiver: '0x0000000000000000000000000000000000000000',
  signatures: '0x000111',
  fundsReqToken: 'USDC',
  fundsReqAmount: 10000n
}

const SAFE = {
  address: INPUT.safe,
  owners: ['0x0000000000000000000000000000000000000001'],
  threshold: 1,
  nonce: 0,
  version: '1.3.0',
  guard: '0x865544E0599589BA604b0449858695937d571382'
}

describe('SafenetController', () => {
  let safenetController: SafenetController
  let safeService: SafeService
  let ethereumERC20Service: EthereumERC20Service

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetTransactionEntity]),
        TransactionModule // TODO: Should be mocked in theory...
      ],
      controllers: [SafenetController],
      providers: [
        SafenetService,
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
            getBalance: ({}) => 1000000000n, // 1000.000000 USDC
            getAllowance: ({}) => 1000000000n // 1000.000000 USDC
          }
        },
        {
          provide: SafeService,
          useValue: {
            loadSafe: () => SAFE,
            createSafeTransaction: () => {},
            signSafeTransaction: () => {},
            executeSafeTransaction: () => '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'
          }
        }
      ]
    }).compile()

    safenetController = app.get<SafenetController>(SafenetController)
    safeService = app.get<SafeService>(SafeService)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
  })

  describe('executeTransaction', () => {
    it('should fail due to a low USDC balance of the processor safe (liquidity pool)', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)
      await expect(safenetController.executeTx(INPUT)).rejects.toThrow(ProcessorInsufficientBalanceError)
    })

    it('should fail if the guard is not enabled on user-safe', async () => {
      jest.spyOn(safeService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })
      await expect(safenetController.executeTx(INPUT)).rejects.toThrow(NoGuardError)
    })

    it('should fail if user-safe has an insufficient balance', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (processor balance)
        .mockResolvedValueOnce(0n) // second call (user balance)
      await expect(safenetController.executeTx(INPUT)).rejects.toThrow(UserInsufficientBalanceError)
    })

    it('should fail if user-safe has an insufficient allowance', async () => {
      jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValue(0n)
      await expect(safenetController.executeTx(INPUT)).rejects.toThrow(InsufficientAllowanceError)
    })

    it('should return a valid safenet transaction', async () => {
      const tx = await safenetController.executeTx(INPUT)
      expect(tx.id).toEqual(expect.any(String))
      expect(tx.safe).toEqual(INPUT.safe)
    })

    //TODO: Add more tests
  })
})
