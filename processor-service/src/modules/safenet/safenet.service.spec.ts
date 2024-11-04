import { Test, TestingModule } from '@nestjs/testing'
import { CHAIN_ID_BASE_SEPOLIA, CHAIN_ID_SEPOLIA, TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { SafenetService } from './safenet.service'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { TypeOrmModule } from '@nestjs/typeorm'
import { PersistenceModule } from '../persistence/persistence.module'
import {
  InsufficientAllowanceError,
  NoGuardError,
  ProcessorInsufficientBalanceError,
  UserInsufficientBalanceError
} from './safenet.error'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetScheduler } from './safenet.scheduler'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { OperationType, SafeTransaction } from '@safe-global/safe-core-sdk-types'
import { ConsoleLogger } from '@nestjs/common'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { ExecTransactionDTO } from './dto/exectransaction.dto'
import { RecipientSignatureRequestEntity } from './guarantee/recipientsignature/recipientsignature.request.entity'

const SRC_CHAIN_ID = CHAIN_ID_SEPOLIA
const DEST_CHAIN_ID = CHAIN_ID_BASE_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const EXECUTION_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'

const SAFE = {
  chainId: SRC_CHAIN_ID,
  address: SAFE_ADDR,
  nonce: 5,
  threshold: 1,
  owners: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'],
  guard: GUARD_ADDR,
  version: '1.3.0+L2'
}

const EXEC_TX: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  srcChainId: CHAIN_ID_SEPOLIA,
  destChainId: CHAIN_ID_BASE_SEPOLIA,

  to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  value: 0n,
  data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
  operation: '0',
  gasToken: '0x0000000000000000000000000000000000000000',
  safeTxGas: 0n,
  baseGas: 0n,
  gasPrice: 0n,
  refundReceiver: '0x0000000000000000000000000000000000000000',
  signatures:
    '0x45974d6041b53f61a2e28b8489ce3399b74c7cfffd818280d62e82047dd4834a0acdcd6e1ff27d7423ec3547bd2d43a1d1db853978dbe27c3abfd6d74295d6c820',

  safeTxHash: SAFE_TX_HASH,

  dataDecoded: {
    method: 'transfer',
    parameters: [
      {
        name: 'to',
        type: 'address',
        value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
      },
      {
        name: 'amount',
        type: 'uint256',
        value: '10000'
      }
    ]
  },
  fundsRequested: {
    token: 'USDC',
    amount: 10000n
  }
}

describe('SafenetService', () => {
  let safenetService: SafenetService
  let safeTransactionService: SafeTransactionService
  let ethereumERC20Service: EthereumERC20Service
  let transactionPersistence: TransactionPersistence
  let safeService: SafeService

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetTransactionEntity, RecipientSignatureRequestEntity]),
        PersistenceModule // TODO: Should be mocked in theory...
      ],
      controllers: [],
      providers: [
        SafenetScheduler,
        SafenetService,
        SafenetMultisigTxParser,
        SafeService,
        TransactionPersistence,
        NoContractRecipientGuaranteeCheck,
        NoDelegateCallGuaranteeCheck,
        RecipientSignatureGuaranteeCheck,
        // Stub services
        {
          provide: EthereumService,
          useValue: {}
        },
        {
          provide: EthereumERC20Service,
          useValue: {
            getToken: ({ token }) => ({
              address: token,
              name: 'USDC',
              symbol: 'USDC',
              decimals: 6
            }),
            getBalance: jest.fn(),
            getAllowance: jest.fn()
          }
        },
        {
          provide: SafeTransactionService,
          useValue: {
            loadSafe: () => SAFE,
            getPendingMultisigTransactions: () => [EXEC_TX]
          }
        }
      ]
    })
      .setLogger(new ConsoleLogger())
      .compile()

    safenetService = app.get<SafenetService>(SafenetService)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    safeService = app.get<SafeService>(SafeService)
  })

  beforeEach(async () => {
    await safenetService.registerSafe({ chainId: SRC_CHAIN_ID, safe: SAFE_ADDR })
    await safenetService.registerSafe({ chainId: DEST_CHAIN_ID, safe: SAFE_ADDR })
  })

  describe('execSafenetTransaction', () => {
    it('should fail due to a low USDC balance of the processor safe (liquidity pool)', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)
      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(ProcessorInsufficientBalanceError)
    })

    it('should fail if the guard is not enabled on user-safe', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(1000000000n)

      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })

      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(NoGuardError)
    })

    it('should fail if user-safe has an insufficient balance', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(1000000000n)

      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 0n,
        breakdown: {
          [SRC_CHAIN_ID]: 0n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })

      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(UserInsufficientBalanceError)
    })

    it('should fail if user-safe has an insufficient allowance', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(1000000000n)

      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: 10000n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })
      jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValueOnce(0n)

      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(InsufficientAllowanceError)
    })

    it('should execute a Safenet transaction', async () => {
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: 10000n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })

      jest.spyOn(safeService, 'executeSafeTransaction').mockResolvedValueOnce(EXECUTION_HASH)

      const mockSafeTransaction: SafeTransaction = {
        data: {
          ...EXEC_TX,
          nonce: 5,
          operation: OperationType.Call,
          safeTxGas: EXEC_TX.safeTxGas.toString(),
          baseGas: EXEC_TX.baseGas.toString(),
          gasPrice: EXEC_TX.gasPrice.toString(),
          value: EXEC_TX.value.toString()
        },
        signatures: new Map(),
        getSignature: jest.fn(),
        addSignature: jest.fn(),
        encodedSignatures: jest.fn()
      }

      jest.spyOn(safeService, 'createSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)
      jest.spyOn(safeService, 'signSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)

      await safenetService.execSafenetTransaction(EXEC_TX)

      const txFromPersistence = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
      expect(txFromPersistence).toEqual({
        safe: SAFE_ADDR,
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        safeTxHash: SAFE_TX_HASH,
        to: EXEC_TX.to,
        value: BigInt(EXEC_TX.value),
        data: EXEC_TX.data,
        operation: EXEC_TX.operation.toString(),
        safeTxGas: BigInt(EXEC_TX.safeTxGas),
        baseGas: BigInt(EXEC_TX.baseGas),
        gasPrice: BigInt(EXEC_TX.gasPrice),
        gasToken: EXEC_TX.gasToken,
        refundReceiver: EXEC_TX.refundReceiver,
        signatures: expect.any(String),
        fundsReqToken: EXEC_TX.fundsRequested?.token,
        fundsReqAmount: EXEC_TX.fundsRequested?.amount,
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        processor: expect.any(String),
        executionHash: EXECUTION_HASH,
        settlementHash: null,
        status: 'PROCESSING'
      })
    })

    it('should take into account funds available at the destination chain', async () => {
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: 10000n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })

      jest.spyOn(safeService, 'executeSafeTransaction').mockResolvedValueOnce(EXECUTION_HASH)

      const mockSafeTransaction: SafeTransaction = {
        data: {
          to: EXEC_TX.to,
          value: EXEC_TX.value.toString(),
          data: EXEC_TX.data,
          operation: parseInt(EXEC_TX.operation),
          safeTxGas: EXEC_TX.safeTxGas.toString(),
          baseGas: EXEC_TX.baseGas.toString(),
          gasPrice: EXEC_TX.gasPrice.toString(),
          gasToken: EXEC_TX.gasToken,
          refundReceiver: EXEC_TX.refundReceiver,
          nonce: 5
        },
        signatures: new Map(),
        getSignature: jest.fn(),
        addSignature: jest.fn(),
        encodedSignatures: jest.fn()
      }

      jest.spyOn(safeService, 'createSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)
      jest.spyOn(safeService, 'signSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)

      await safenetService.execSafenetTransaction(EXEC_TX)

      const txFromPersistence = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
      expect(txFromPersistence).toMatchObject({
        safe: SAFE_ADDR,
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        safeTxHash: SAFE_TX_HASH,
        to: EXEC_TX.to,
        value: EXEC_TX.value,
        data: EXEC_TX.data,
        operation: EXEC_TX.operation,
        safeTxGas: EXEC_TX.safeTxGas,
        baseGas: EXEC_TX.baseGas,
        gasPrice: EXEC_TX.gasPrice,
        gasToken: EXEC_TX.gasToken,
        refundReceiver: EXEC_TX.refundReceiver,
        signatures: expect.any(String),
        fundsReqToken: EXEC_TX.fundsRequested?.token,
        fundsReqAmount: EXEC_TX.fundsRequested?.amount,
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        processor: expect.any(String),
        executionHash: EXECUTION_HASH,
        settlementHash: null,
        status: 'PROCESSING'
      })
    })

    it('should take into account pending payments', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(1000000000n)

      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 0n,
        breakdown: {
          [SRC_CHAIN_ID]: 0n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 10000n
      })

      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(UserInsufficientBalanceError)
    })
  })
})
