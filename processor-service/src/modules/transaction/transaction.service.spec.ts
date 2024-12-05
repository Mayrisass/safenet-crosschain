import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { CHAINS, Safe, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'

import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { TestDbModule } from '../../libs/test/test-db.module'
import { AccountService } from '../account/account.service'
import { BalanceService } from '../balance/balance.service'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { RelayerService } from '../relayer/relayer.service'
import { ExecTransactionDTO, ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { InsufficientAllowanceError, NoGuardError, ProcessorInsufficientBalanceError } from './transaction.error'
import { TransactionModule } from './transaction.module'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import { TransactionService } from './transaction.service'

const CHAIN_ID_BASE_SEPOLIA = CHAINS.BASE_SEPOLIA
const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SRC_CHAIN_ID = CHAIN_ID_SEPOLIA
const DEST_CHAIN_ID = CHAIN_ID_BASE_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const EXECUTION_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'

const SAFE: Safe = {
  chainId: SRC_CHAIN_ID,
  address: SAFE_ADDR,
  nonce: 5,
  threshold: 1,
  owners: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'],
  guard: GUARD_ADDR,
  version: '1.3.0+L2'
}

const MULTISIG_TX: SafeMultisigTransactionResponse = {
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

const EXEC_TX_REQUEST: ExecTransactionRequestDTO = {
  safe: SAFE_ADDR,
  chainId: CHAIN_ID_BASE_SEPOLIA,
  safeTxHash: SAFE_TX_HASH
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

describe('TransactionService', () => {
  let transactionService: TransactionService
  let transactionMultisigTxParser: TransactionMultisigTxParser
  let safeTransactionService: SafeTransactionService
  let ethereumERC20Service: EthereumERC20Service
  let transactionPersistence: TransactionPersistence
  let relayerService: RelayerService
  let accountService: AccountService
  let balanceService: BalanceService
  let app: INestApplication

  beforeEach(async () => {
    // Why we're mocking the EthereumEventListenerService:
    // The JSON-RPC Service imports the SafenetService which in turn imports the EthereumEventListenerService
    // Because we're mocking many dependencies, the EthereumEventListenerService fails to properly clean up because somewhere in the tree something is mocked..
    // There are two solutions to this:
    // 1. Figure out which mock is causing the issue and fix that one
    // 2. Mock the EthereumEventListenerService
    // Since the EthereumEventListenerService is irrelevant to this test suite, we just mock it
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, TransactionModule],
      controllers: []
    })
      .overrideProvider(EthereumEventListenerService)
      .useValue(createMock<EthereumEventListenerService>())
      .compile()

    app = moduleFixture.createNestApplication()

    transactionService = app.get<TransactionService>(TransactionService)
    transactionMultisigTxParser = app.get<TransactionMultisigTxParser>(TransactionMultisigTxParser)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    relayerService = app.get<RelayerService>(RelayerService)
    accountService = app.get<AccountService>(AccountService)
    balanceService = app.get<BalanceService>(BalanceService)
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('execSafenetTransaction', () => {
    beforeEach(async () => {
      jest.spyOn(accountService, 'getSafe').mockResolvedValueOnce({
        chainId: SRC_CHAIN_ID,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR,
        guarantees: []
      })
    })

    it('should fail due to a low USDC balance of the processor safe (liquidity pool)', async () => {
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(EXEC_TX)
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(SAFE)
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        ProcessorInsufficientBalanceError
      )
    })

    it('should fail if the guard is not enabled on user-safe', async () => {
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(EXEC_TX)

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

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(NoGuardError)
    })

    it('should fail if user-safe has an insufficient allowance', async () => {
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(EXEC_TX)

      jest.spyOn(safeTransactionService, 'loadSafe').mockImplementation(async (safe) => ({
        ...SAFE,
        address: safe.safeAddress
      }))

      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(1000000000n)
      jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValueOnce(0n)

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        InsufficientAllowanceError
      )
    })

    it('should execute a Safenet transaction, create a settlement and persist both in DB', async () => {
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(EXEC_TX)

      jest.spyOn(safeTransactionService, 'loadSafe').mockImplementation(async (safe) => ({
        ...SAFE,
        address: safe.safeAddress
      }))

      jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValue(10000n)
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValue(10000n)
      jest.spyOn(balanceService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 10000n,
        breakdown: {
          [SRC_CHAIN_ID]: 10000n,
          [DEST_CHAIN_ID]: 0n
        },
        pendingPayment: 0n
      })
      jest.spyOn(relayerService, 'relay').mockResolvedValueOnce(EXECUTION_HASH)

      await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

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
    })
  })
})
