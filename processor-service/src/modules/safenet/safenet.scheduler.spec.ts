import { Test, TestingModule } from '@nestjs/testing'
import crypto, { randomUUID } from 'crypto'
import { Address, Hex } from 'viem'
import { createMock } from '@golevelup/ts-jest'
import { getRepositoryToken } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { CHAIN_ID_BASE_SEPOLIA, CHAIN_ID_SEPOLIA, generateAccount } from '../../libs/test/test.utils'
import { SafenetService } from './safenet.service'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetScheduler } from './safenet.scheduler'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { TestDbModule } from '../../libs/test/test-db.module'
import { RelayerService } from '../relayer/relayer.service'
import { SafenetModule } from './safenet.module'

const SRC_CHAIN_ID = CHAIN_ID_SEPOLIA
const DEST_CHAIN_ID = CHAIN_ID_BASE_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const EXECUTION_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'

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

describe('SafenetScheduler', () => {
  let relayerService: RelayerService
  let safenetService: SafenetService
  let safenetScheduler: SafenetScheduler
  let safeTransactionService: SafeTransactionService
  let transactionPersistence: TransactionPersistence
  let settlementPersistence: SettlementPersistence
  let txRepository: Repository<SafenetTransactionEntity>
  let ethereumERC20Service: EthereumERC20Service
  let app: TestingModule

  beforeEach(async () => {
    // Why we're mocking the EthereumEventListenerService:
    // The JSON-RPC Service imports the SafenetService which in turn imports the EthereumEventListenerService
    // Because we're mocking many dependencies, the EthereumEventListenerService fails to properly clean up because somewhere in the tree something is mocked..
    // There are two solutions to this:
    // 1. Figure out which mock is causing the issue and fix that one
    // 2. Mock the EthereumEventListenerService
    // Since the EthereumEventListenerService is irrelevant to this test suite, we just mock it
    app = await Test.createTestingModule({
      imports: [TestDbModule, SafenetModule],
      controllers: []
    })
      .overrideProvider(EthereumEventListenerService)
      .useValue(createMock<EthereumEventListenerService>())
      .overrideProvider(SafeService)
      .useValue(createMock<SafeService>())
      .useMocker(createMock)
      .compile()

    relayerService = app.get<RelayerService>(RelayerService)
    safenetService = app.get<SafenetService>(SafenetService)
    safenetScheduler = app.get<SafenetScheduler>(SafenetScheduler)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
    txRepository = app.get<Repository<SafenetTransactionEntity>>(getRepositoryToken(SafenetTransactionEntity))
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
  })

  beforeEach(async () => {
    await safenetService.registerSafe({ chainId: SRC_CHAIN_ID, safe: SAFE_ADDR, guarantees: [] })
    await safenetService.registerSafe({ chainId: DEST_CHAIN_ID, safe: SAFE_ADDR, guarantees: [] })

    // Mock SafeTransactionService
    jest.spyOn(safeTransactionService, 'loadSafe').mockImplementation(async (safe) => {
      return {
        chainId: SRC_CHAIN_ID,
        nonce: 5,
        threshold: 1,
        owners: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'],
        guard: GUARD_ADDR,
        version: '1.3.0+L2',
        address: safe.safeAddress
      }
    })

    // Mock ERC20 Service
    jest.spyOn(ethereumERC20Service, 'getToken').mockImplementationOnce(async ({ token }) => ({
      address: token,
      name: 'USDC',
      symbol: 'USDC',
      decimals: 6
    }))
    jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValue(1000000000n) // 1000.000000 USDC
    jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValue(1000000000n) // 1000.000000 USDC

    // Mock SafeService
    jest.spyOn(relayerService, 'relay').mockResolvedValue(EXECUTION_HASH)
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('findAndExecutePendingMultisigTransactions', () => {
    it('should find a pending Multisig transaction and execute a Safenet transaction', async () => {
      jest.spyOn(safeTransactionService, 'getPendingMultisigTransactions').mockImplementation(async (params) => {
        if (params.chainId === DEST_CHAIN_ID) {
          return {
            count: 1,
            results: [PENDING_MULTISIG_TX]
          }
        }
        return {
          count: 0,
          results: []
        }
      })

      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValue({
        availableBalance: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: 10000n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })
      jest.spyOn(relayerService, 'relay').mockResolvedValueOnce(EXECUTION_HASH)

      await safenetScheduler.findAndExecutePendingMultisigTransactions()
      const tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)

      expect(tx).toEqual({
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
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
        fundsSettlements: expect.arrayContaining([
          {
            chainId: SRC_CHAIN_ID,
            amount: 10000n,
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date),
            id: expect.any(String),
            status: 'PROCESSING',
            token: 'USDC',
            settlementHash: null
          }
        ])
      })
    })

    it('should skip bad transactions', async () => {
      const { address: secondSafe } = generateAccount()
      jest.spyOn(safeTransactionService, 'getPendingMultisigTransactions').mockImplementation(async (params) => {
        if (params.chainId !== DEST_CHAIN_ID) {
          return {
            count: 0,
            results: []
          }
        }
        if (params.safeAddress === secondSafe) {
          return {
            count: 1,
            results: [
              {
                ...PENDING_MULTISIG_TX,
                safe: secondSafe,
                safeTxHash: '0x' + crypto.randomBytes(32).toString('hex'),
                nonce: 0
              }
            ]
          }
        }

        return {
          count: 1,
          results: [PENDING_MULTISIG_TX]
        }
      })

      const ogExec = safenetService.execSafenetTransaction.bind(safenetService)
      jest.spyOn(safenetService, 'execSafenetTransaction').mockImplementation(async (params) => {
        if (params.safe.toLowerCase() === secondSafe.toLowerCase()) {
          throw new Error('Bad Safe')
        }

        return ogExec(params)
      })
      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: 10000n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })
      jest.spyOn(relayerService, 'relay').mockResolvedValueOnce(EXECUTION_HASH)

      expect(await safenetScheduler.findAndExecutePendingMultisigTransactions()).toEqual(1)
    })

    it('should execute transactions with 0 pre-fund, but without a 0 value pre-fund ERC20 transfer', async () => {
      const ZERO_PREFUND_TX: SafeMultisigTransactionResponse = {
        ...PENDING_MULTISIG_TX,
        data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000000000',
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
              value: '0'
            }
          ]
        }
      }

      jest.spyOn(safeTransactionService, 'getPendingMultisigTransactions').mockImplementation(async (params) => {
        if (params.chainId !== DEST_CHAIN_ID) {
          return {
            count: 0,
            results: []
          }
        }

        return {
          count: 1,
          results: [ZERO_PREFUND_TX]
        }
      })

      jest.spyOn(safenetService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 0n,
        breakdown: {
          [SRC_CHAIN_ID]: 0n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })
      const relayMock = jest.spyOn(relayerService, 'relay').mockResolvedValueOnce(EXECUTION_HASH)

      expect(await safenetScheduler.findAndExecutePendingMultisigTransactions()).toEqual(1)

      expect(relayMock.mock.calls[0][0].transactions).toHaveLength(1)
    })
  })

  describe('settleProcessingSafenetSettlements', () => {
    it('should find one processing safenet transaction and settle it', async () => {
      jest.spyOn(relayerService, 'relay').mockResolvedValueOnce(EXECUTION_HASH)

      const transaction: SafenetTransactionEntity = {
        id: randomUUID(),
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
        safeTxHash: SAFE_TX_HASH,
        to: PENDING_MULTISIG_TX.to,
        value: BigInt(PENDING_MULTISIG_TX.value),
        data: PENDING_MULTISIG_TX.data as Hex,
        operation: PENDING_MULTISIG_TX.operation.toString(),
        safeTxGas: BigInt(PENDING_MULTISIG_TX.safeTxGas),
        baseGas: BigInt(PENDING_MULTISIG_TX.baseGas),
        gasPrice: BigInt(PENDING_MULTISIG_TX.gasPrice),
        gasToken: PENDING_MULTISIG_TX.gasToken,
        refundReceiver: PENDING_MULTISIG_TX.refundReceiver as Address,
        signatures: '0x112233',
        fundsReqToken: 'USDC',
        fundsReqAmount: 10000n,
        processor: '0xe126b356879d351A97FC6fb93fcb49A7F0e43675',
        executionHash: EXECUTION_HASH,
        fundsSettlements: [],
        createdAt: new Date(),
        updatedAt: new Date()
      }

      // Making typescript happy, it wants the whole transaction instance for settlements
      const settlementId = randomUUID()
      transaction.fundsSettlements = [
        {
          id: settlementId,
          chainId: SRC_CHAIN_ID,
          createdAt: new Date(),
          updatedAt: new Date(),
          transaction: transaction,
          token: 'USDC',
          amount: 10000n,
          status: 'PROCESSING'
        }
      ]
      await txRepository.save(transaction)

      await safenetScheduler.settleProcessingSafenetSettlements()

      const settlement = await settlementPersistence.getById(settlementId)
      expect(settlement).toEqual({
        id: settlementId,
        chainId: SRC_CHAIN_ID,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        token: 'USDC',
        amount: 10000n,
        settlementHash: EXECUTION_HASH,
        status: 'SETTLED'
      })
    })
  })
})
