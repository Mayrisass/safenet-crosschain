import { Test, TestingModule } from '@nestjs/testing'
import { CHAIN_ID_BASE_SEPOLIA, CHAIN_ID_SEPOLIA } from '../../libs/test/test.utils'
import { SafenetService } from './safenet.service'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import {
  SafenetTransactionEntity,
  SafenetTransactionFundsSettlementEntity
} from '../persistence/entity/safenet-transaction.entity'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { PersistenceModule } from '../persistence/persistence.module'
import { InsufficientAllowanceError, NoGuardError, ProcessorInsufficientBalanceError } from './safenet.error'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetScheduler } from './safenet.scheduler'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { OperationType, SafeTransaction } from '@safe-global/safe-core-sdk-types'
import { ConsoleLogger } from '@nestjs/common'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { ExecTransactionDTO } from './dto/exectransaction.dto'
import { RecipientSignatureRequestEntity } from './guarantee/recipientsignature/recipientsignature.request.entity'
import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { SafenetSafeEntity } from '../persistence/entity/safenet-safe.entity'
import { Address, Hex, Log, padHex, zeroAddress } from 'viem'
import { SafeNotFoundException } from '../persistence/persistence.error'
import { Repository } from 'typeorm'
import { TestDbModule } from '../../libs/test/test-db.module'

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
  chainId: CHAIN_ID_BASE_SEPOLIA,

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
  },
  fundsSources: [
    {
      chainId: SRC_CHAIN_ID,
      amount: 10000n
    }
  ]
}

describe('SafenetService', () => {
  let safenetService: SafenetService
  let safeTransactionService: SafeTransactionService
  let ethereumERC20Service: EthereumERC20Service
  let transactionPersistence: TransactionPersistence
  let safeService: SafeService
  let safeRepository: Repository<SafenetSafeEntity>
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [
        TestDbModule,
        TypeOrmModule.forFeature([
          SafenetSafeEntity,
          SafenetTransactionEntity,
          RecipientSignatureRequestEntity,
          SafenetTransactionFundsSettlementEntity
        ]),
        PersistenceModule // TODO: Should be mocked in theory...
      ],
      controllers: [],
      providers: [
        SafenetScheduler,
        SafenetService,
        SafenetMultisigTxParser,
        SafeService,
        TransactionPersistence,
        SettlementPersistence,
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
          provide: EthereumEventListenerService,
          useValue: {}
        },
        {
          provide: SafeTransactionService,
          useValue: {
            loadSafe: ({ safeAddress, chainId }) => Promise.resolve({ ...SAFE, chainId, address: safeAddress }),
            getPendingMultisigTransactions: () => Promise.resolve([EXEC_TX])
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
    safeRepository = app.get<Repository<SafenetSafeEntity>>(getRepositoryToken(SafenetSafeEntity))
  })

  describe('register/unregister a Safenet-enabled Safe', () => {
    const makeChangedGuardEvent = (safeAddress: Address, guardAddress: Address) =>
      ({
        eventName: 'ChangedGuard',
        address: safeAddress,
        blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
        blockNumber: 5338747n,
        data: '0x',
        logIndex: 65,
        removed: false,
        topics: [
          '0x1151116914515bc0891ff9047a6cb32cf902546f83066499bcf8ba33d2353fa2',
          padHex(guardAddress as Hex, { size: 32 })
        ],
        transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
        transactionIndex: 50
      }) as Log

    it('should register sucessfully a Safenet-enabled Safe with some guarantees', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)
      await safenetService.onChangedGuard(CHAIN_ID_SEPOLIA, event)

      expect(await safenetService.getSafe(CHAIN_ID_SEPOLIA, SAFE_ADDR)).toEqual({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR,
        guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
      })
    })

    it('should do nothing if the Safe is already registered', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)
      await safenetService.onChangedGuard(CHAIN_ID_SEPOLIA, event)
      await safenetService.onChangedGuard(CHAIN_ID_SEPOLIA, event)
      expect(await safenetService.getSafe(CHAIN_ID_SEPOLIA, SAFE_ADDR)).toEqual({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR,
        guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
      })
    })

    it('should unregister a Safenet-enabled Safe', async () => {
      const event1 = makeChangedGuardEvent(SAFE_ADDR, GUARD_ADDR)
      await safenetService.onChangedGuard(CHAIN_ID_SEPOLIA, event1)
      const event2 = makeChangedGuardEvent(SAFE_ADDR, zeroAddress)
      await safenetService.onChangedGuard(CHAIN_ID_SEPOLIA, event2)

      await expect(safenetService.getSafe(CHAIN_ID_SEPOLIA, SAFE_ADDR)).rejects.toThrow(SafeNotFoundException)

      const safe = await safeRepository.findOneBy({ safe: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toMatchObject({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR, guard: GUARD_ADDR, active: false })
    })

    it('should do nothing if the Safe is not registered', async () => {
      const event = makeChangedGuardEvent(SAFE_ADDR, zeroAddress)
      await safenetService.onChangedGuard(CHAIN_ID_SEPOLIA, event)

      const safe = await safeRepository.findOneBy({ safe: SAFE_ADDR, chainId: CHAIN_ID_SEPOLIA })
      expect(safe).toBeNull()
      await expect(safenetService.getSafe(CHAIN_ID_SEPOLIA, SAFE_ADDR)).rejects.toThrow(SafeNotFoundException)
    })
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('execSafenetTransaction', () => {
    beforeEach(async () => {
      await safenetService.registerSafe({ chainId: SRC_CHAIN_ID, safe: SAFE_ADDR, guarantees: [] })
      await safenetService.registerSafe({ chainId: DEST_CHAIN_ID, safe: SAFE_ADDR, guarantees: [] })
    })

    it('should fail due to a low USDC balance of the processor safe (liquidity pool)', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)
      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(ProcessorInsufficientBalanceError)
    })

    it('should fail if the guard is not enabled on user-safe', async () => {
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(1000000000n)

      // Mock loadSafe for processor-safe
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })
      // Mock loadSafe for user-safe
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })

      await expect(safenetService.execSafenetTransaction(EXEC_TX)).rejects.toThrow(NoGuardError)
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

    it('should execute a Safenet transaction, create a settlement and persist both in DB', async () => {
      const allowanceSpy = jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValue(10000n)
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
        chainId: DEST_CHAIN_ID,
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
        fundsSettlements: expect.arrayContaining([
          {
            chainId: SRC_CHAIN_ID,
            amount: EXEC_TX.fundsSources[0].amount,
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date),
            token: EXEC_TX.fundsRequested?.token,
            status: 'PROCESSING',
            id: expect.any(String),
            settlementHash: null
          }
        ])
      })

      allowanceSpy.mockRestore()
    })
  })
})
