import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  SafeService,
  SafeTransactionService,
  generateAccount,
  EthereumERC20Service,
  waitForJobToComplete,
  RelayerService,
  Safe
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import crypto from 'crypto'
import { Address, Hex, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { BalanceService } from '../balance/balance.service'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SimulationResultDTO } from './dto/simulation.dto'
import { TransactionModule } from './transaction.module'
import { TransactionQueue } from './transaction.queue'
import { TransactionScheduler } from './transaction.scheduler'
import { TransactionService } from './transaction.service'

const SRC_CHAIN_ID = CHAINS.SEPOLIA
const DEST_CHAIN_ID = CHAINS.BASE_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const EXECUTION_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'
const PROCESSOR_SAFE_ADDR = '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD'
const FEE_BENEFICIARY = '0xB281b463877454e56838CA36E1F755D28E2F369E'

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

describe('TransactionScheduler', () => {
  let relayerService: RelayerService
  let transactionService: TransactionService
  let transactionQueue: TransactionQueue
  let transactionScheduler: TransactionScheduler
  let safeTransactionService: SafeTransactionService
  let transactionPersistence: TransactionPersistence
  let accountService: AccountService
  let allowanceService: AllowanceService
  let balanceService: BalanceService
  let ethereumERC20Service: EthereumERC20Service
  let app: INestApplication
  let addTxToExecQueueSpy: jest.SpyInstance

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, TransactionModule],
      controllers: []
    })
      .overrideProvider(SafeService)
      .useValue(createMock<SafeService>())
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    transactionScheduler = app.get<TransactionScheduler>(TransactionScheduler)
    transactionService = app.get<TransactionService>(TransactionService)
    transactionQueue = app.get<TransactionQueue>(TransactionQueue)
    relayerService = app.get<RelayerService>(RelayerService)
    balanceService = app.get<BalanceService>(BalanceService)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
    accountService = app.get<AccountService>(AccountService)
    allowanceService = app.get<AllowanceService>(AllowanceService)
  })

  beforeEach(async () => {
    // Mock necessary services
    jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
      createMock<Safe>({
        chainId: CHAINS.SEPOLIA,
        address: SAFE_ADDR
      })
    )
    jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValue()
    jest.spyOn(allowanceService, 'loadPastAllowancesSpenders').mockResolvedValue([])

    await accountService.registerSafe({
      chainId: SRC_CHAIN_ID,
      safeAddress: SAFE_ADDR,
      blockNumber: BigInt(1704067200)
    })
    await accountService.registerSafe({
      chainId: DEST_CHAIN_ID,
      safeAddress: SAFE_ADDR,
      blockNumber: BigInt(1704067200)
    })

    // Mock SafeTransactionService
    jest.spyOn(safeTransactionService, 'loadSafe').mockImplementation(async (safe) => {
      return {
        chainId: SRC_CHAIN_ID,
        nonce: 5,
        threshold: 1,
        owners: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'],
        guard: GUARD_ADDR,
        version: '1.3.0+L2',
        address: safe.safeAddress,
        fallbackHandler: zeroAddress,
        modules: [],
        singleton: '0x29fcb43b46531bca003ddc8fcb67ffe91900c762'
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
    jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValue(EXECUTION_HASH)

    addTxToExecQueueSpy = jest.spyOn(transactionQueue, 'addTransactionToExecutionQueue')
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('findAndEnqueuePendingMultisigTransactionsForExecution', () => {
    it('should find a pending Multisig transaction and execute a Safenet transaction', async () => {
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(PENDING_MULTISIG_TX)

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

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValue({
        total: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 10000n,
            balance: 10000n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [DEST_CHAIN_ID]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(createMock<SimulationResultDTO>())
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(EXECUTION_HASH)

      await transactionScheduler.findAndEnqueuePendingMultisigTransactionsForExecution()

      // Wait for the job to be processed by the worker
      const job = await addTxToExecQueueSpy.mock.results[0].value
      await waitForJobToComplete(job)

      const tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)

      expect(tx).toMatchObject({
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
        liquidityProvider: PROCESSOR_SAFE_ADDR,
        safeTx: {
          safe: SAFE_ADDR,
          chainId: DEST_CHAIN_ID,
          safeTxHash: SAFE_TX_HASH,
          to: PENDING_MULTISIG_TX.to,
          value: BigInt(PENDING_MULTISIG_TX.value),
          data: PENDING_MULTISIG_TX.data as Hex,
          operation: PENDING_MULTISIG_TX.operation.toString(),
          safeTxGas: BigInt(PENDING_MULTISIG_TX.safeTxGas),
          baseGas: BigInt(PENDING_MULTISIG_TX.baseGas),
          gasToken: PENDING_MULTISIG_TX.gasToken,
          refundReceiver: PENDING_MULTISIG_TX.refundReceiver as Address,
          signatures: expect.any(String)
        },
        spends: [
          {
            amount: 10000n,
            token: 'USDC'
          }
        ],
        debits: [
          {
            chainId: SRC_CHAIN_ID,
            amount: 10000n,
            token: 'USDC',
            feeBeneficiary: FEE_BENEFICIARY,
            feeAmount: 0n,
            status: 'PENDING',
            initTxHash: null,
            executionTxHash: null,
            index: 0
          }
        ],
        status: 'SUBMITTED',
        fulfillmentTxHash: EXECUTION_HASH,
        attestationHash: null,
        fulfilledAt: null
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

      const ogExec = transactionService.execSafenetTransaction.bind(transactionService)
      jest.spyOn(transactionService, 'execSafenetTransaction').mockImplementationOnce(async (params) => {
        if (params.safe.toLowerCase() === secondSafe.toLowerCase()) {
          throw new Error('Bad Safe')
        }

        return ogExec(params)
      })
      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValueOnce({
        total: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 10000n,
            balance: 10000n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [DEST_CHAIN_ID]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })
      const relayMock = jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(EXECUTION_HASH)

      await transactionScheduler.findAndEnqueuePendingMultisigTransactionsForExecution()

      expect(relayMock).not.toHaveBeenCalled()
    })

    it('should only relay the transaction if there is no prefunding', async () => {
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

      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(ZERO_PREFUND_TX)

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

      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValueOnce({
        total: 0n,
        breakdown: {
          [SRC_CHAIN_ID]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [DEST_CHAIN_ID]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(createMock<SimulationResultDTO>())
      const relayMock = jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(EXECUTION_HASH)

      await transactionScheduler.findAndEnqueuePendingMultisigTransactionsForExecution()

      // Wait for the job to be processed by the worker
      const job = await addTxToExecQueueSpy.mock.results[0].value
      await waitForJobToComplete(job)

      expect(relayMock).toHaveBeenCalledTimes(1)
    })
  })
})
