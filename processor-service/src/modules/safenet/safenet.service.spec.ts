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
import { OperationType, SafeMultisigTransactionResponse, SafeTransaction } from '@safe-global/safe-core-sdk-types'
import { ConsoleLogger } from '@nestjs/common'
import { NoDelegateCallGuaranteeCheck } from './guarantee/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/guarantee.check.nocontractrecipient'
import { EthereumService } from '../../libs/ethereum/ethereum.service'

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

const PENDING_MULTISIG_TX: SafeMultisigTransactionResponse = {
  safe: SAFE_ADDR,
  to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
  value: '0',
  data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
  operation: 0,
  gasToken: '0x0000000000000000000000000000000000000000',
  safeTxGas: 0,
  baseGas: 0,
  gasPrice: '0',
  refundReceiver: '0x0000000000000000000000000000000000000000',
  nonce: 5,
  submissionDate: '2024-09-24T13:56:30.241579Z',
  modified: '2024-09-24T13:56:30.287748Z',
  safeTxHash: SAFE_TX_HASH,
  proposer: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
  isExecuted: false,
  origin: 'safenet',
  confirmationsRequired: 1,
  confirmations: [
    {
      owner: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
      submissionDate: '2024-09-24T13:56:30.287748Z',
      signature:
        '0x45974d6041b53f61a2e28b8489ce3399b74c7cfffd818280d62e82047dd4834a0acdcd6e1ff27d7423ec3547bd2d43a1d1db853978dbe27c3abfd6d74295d6c820',
      signatureType: 'ETH_SIGN'
    }
  ],
  trusted: true,
  // BAD TYPES: those are optional but are marked required in the type definition
  executionDate: '',
  transactionHash: '',
  // @ts-expect-error bad types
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
  }
}

describe('SafenetService', () => {
  let safenetService: SafenetService
  let safeTransactionService: SafeTransactionService
  let ethereumERC20Service: EthereumERC20Service
  let transactionPersistence: TransactionPersistence
  let safenetMultisigTxParser: SafenetMultisigTxParser
  let safeService: SafeService

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SafenetTransactionEntity]),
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
            getBalance: ({}) => 1000000000n, // 1000.000000 USDC
            getAllowance: ({}) => 1000000000n // 1000.000000 USDC
          }
        },
        {
          provide: SafeTransactionService,
          useValue: {
            loadSafe: () => SAFE,
            getPendingMultisigTransactions: () => [PENDING_MULTISIG_TX]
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
    safenetMultisigTxParser = app.get<SafenetMultisigTxParser>(SafenetMultisigTxParser)
    safeService = app.get<SafeService>(SafeService)
  })

  beforeEach(async () => {
    await safenetService.registerSafe({ chainId: SRC_CHAIN_ID, safe: SAFE_ADDR })
  })

  describe('execSafenetTransaction', () => {
    it('should fail due to a low USDC balance of the processor safe (liquidity pool)', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)
      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })

      await expect(safenetService.execSafenetTransaction(tx)).rejects.toThrow(ProcessorInsufficientBalanceError)
    })

    it('should fail if the guard is not enabled on user-safe', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })
      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })

      await expect(safenetService.execSafenetTransaction(tx)).rejects.toThrow(NoGuardError)
    })

    it('should fail if user-safe has an insufficient balance', async () => {
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 0n,
        balanceDst: 0n,
        balanceSrc: 0n,
        pendingPayment: 0n
      })

      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })
      await expect(safenetService.execSafenetTransaction(tx)).rejects.toThrow(UserInsufficientBalanceError)
    })

    it('should fail if user-safe has an insufficient allowance', async () => {
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        balanceDst: 0n,
        balanceSrc: 10000n,
        pendingPayment: 0n
      })
      jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValueOnce(0n)

      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })

      await expect(safenetService.execSafenetTransaction(tx)).rejects.toThrow(InsufficientAllowanceError)
    })

    it('should execute a Safenet transaction', async () => {
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        balanceDst: 0n,
        balanceSrc: 10000n,
        pendingPayment: 0n
      })

      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })

      jest.spyOn(safeService, 'executeSafeTransaction').mockResolvedValueOnce(EXECUTION_HASH)

      const mockSafeTransaction: SafeTransaction = {
        data: {
          ...tx,
          nonce: PENDING_MULTISIG_TX.nonce,
          operation: OperationType.Call,
          safeTxGas: tx.safeTxGas.toString(),
          baseGas: tx.baseGas.toString(),
          gasPrice: tx.gasPrice.toString(),
          value: tx.value.toString()
        },
        signatures: new Map(),
        getSignature: jest.fn(),
        addSignature: jest.fn(),
        encodedSignatures: jest.fn()
      }

      jest.spyOn(safeService, 'createSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)
      jest.spyOn(safeService, 'signSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)

      await safenetService.execSafenetTransaction(tx)

      const txFromPersistence = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
      expect(txFromPersistence).toEqual({
        safe: SAFE_ADDR,
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        safeTxHash: SAFE_TX_HASH,
        to: PENDING_MULTISIG_TX.to,
        value: BigInt(PENDING_MULTISIG_TX.value),
        data: PENDING_MULTISIG_TX.data,
        operation: PENDING_MULTISIG_TX.operation.toString(),
        safeTxGas: BigInt(PENDING_MULTISIG_TX.safeTxGas),
        baseGas: BigInt(PENDING_MULTISIG_TX.baseGas),
        gasPrice: BigInt(PENDING_MULTISIG_TX.gasPrice),
        gasToken: PENDING_MULTISIG_TX.gasToken,
        refundReceiver: PENDING_MULTISIG_TX.refundReceiver,
        signatures: expect.any(String),
        fundsReqToken: 'USDC',
        fundsReqAmount: 10000n,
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
      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        balanceDst: 5000n,
        balanceSrc: 5000n,
        pendingPayment: 0n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })

      jest.spyOn(safeService, 'executeSafeTransaction').mockResolvedValueOnce(EXECUTION_HASH)

      const mockSafeTransaction: SafeTransaction = {
        data: {
          ...tx,
          nonce: PENDING_MULTISIG_TX.nonce,
          operation: OperationType.Call,
          safeTxGas: tx.safeTxGas.toString(),
          baseGas: tx.baseGas.toString(),
          gasPrice: tx.gasPrice.toString(),
          value: tx.value.toString()
        },
        signatures: new Map(),
        getSignature: jest.fn(),
        addSignature: jest.fn(),
        encodedSignatures: jest.fn()
      }

      jest.spyOn(safeService, 'createSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)
      jest.spyOn(safeService, 'signSafeTransaction').mockResolvedValueOnce(mockSafeTransaction)

      await safenetService.execSafenetTransaction(tx)

      const txFromPersistence = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
      expect(txFromPersistence).toEqual({
        safe: SAFE_ADDR,
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        safeTxHash: SAFE_TX_HASH,
        to: PENDING_MULTISIG_TX.to,
        value: BigInt(PENDING_MULTISIG_TX.value),
        data: PENDING_MULTISIG_TX.data,
        operation: PENDING_MULTISIG_TX.operation.toString(),
        safeTxGas: BigInt(PENDING_MULTISIG_TX.safeTxGas),
        baseGas: BigInt(PENDING_MULTISIG_TX.baseGas),
        gasPrice: BigInt(PENDING_MULTISIG_TX.gasPrice),
        gasToken: PENDING_MULTISIG_TX.gasToken,
        refundReceiver: PENDING_MULTISIG_TX.refundReceiver,
        signatures: expect.any(String),
        fundsReqToken: 'USDC',
        fundsReqAmount: 5000n,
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
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 0n,
        balanceDst: 5000n,
        balanceSrc: 5000n,
        pendingPayment: 10000n
      })

      // @ts-expect-error Mocking private method
      jest.spyOn(safenetMultisigTxParser, 'extractFundsRequestedFromTx').mockResolvedValueOnce({
        token: 'USDC',
        amount: 10000n
      })

      const tx = await safenetMultisigTxParser.parse({
        srcChainId: SRC_CHAIN_ID,
        destChainId: DEST_CHAIN_ID,
        tx: PENDING_MULTISIG_TX
      })
      await expect(safenetService.execSafenetTransaction(tx)).rejects.toThrow(UserInsufficientBalanceError)
    })
  })
})
