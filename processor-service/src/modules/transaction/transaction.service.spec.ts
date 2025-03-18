import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  Debit,
  SafeTransactionService,
  Spend,
  EthereumERC20Service,
  RelayerService,
  Safe
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import { SmartContractConfig } from 'src/libs/config/config.schema'
import { Address, Hex, pad, toHex, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { BalanceService } from '../balance/balance.service'
import { AccountNotFoundException, SafeNotFoundException } from '../persistence/persistence.error'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { SimulationResultDTO } from './dto/simulation.dto'
import { SkipExecutionConfirmationMissingError, TransactionAlreadyProcessedError } from './transaction.error'
import { TransactionModule } from './transaction.module'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import { TransactionService } from './transaction.service'
import { encodeSafenetTransaction } from './transaction.utils'

const CHAIN_ID_BASE_SEPOLIA = CHAINS.BASE_SEPOLIA
const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SRC_CHAIN_ID = CHAIN_ID_SEPOLIA
const DEST_CHAIN_ID = CHAIN_ID_BASE_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const EXECUTION_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'
const LP_ADDR = '0x465C15e9e2F3837472B0B204e955c5205270CA9E'
const ALLOWANCE_SPENDER = '0xA6A496e195baa24a299921341930499bC5eD9424'
const USDC_ADDRESS = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'

const MULTISIG_TX: SafeMultisigTransactionResponse = {
  safe: SAFE_ADDR,
  to: USDC_ADDRESS,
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

const SPENDS_AND_DEBITS: { spends: Spend[]; debits: Debit[] } = {
  spends: [
    {
      token: 'USDC',
      amount: 10000n
    }
  ],
  debits: [
    {
      chainId: SRC_CHAIN_ID,
      token: 'USDC',
      amount: 10000n,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 0,
      safe: SAFE_ADDR
    }
  ]
}

const makeSimulationResult = (): SimulationResultDTO => {
  return createMock<SimulationResultDTO>({
    transaction: createMock({
      logs: [
        createMock({
          raw: createMock({
            address: USDC_ADDRESS,
            topics: [
              // Keccak-256(Approval(address,address,uint256))
              '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925',
              // Owner
              pad(SAFE_ADDR, { size: 32 }),
              // Spender
              pad(ALLOWANCE_SPENDER, { size: 32 }),
              // Amount
              pad(toHex(10000n), { size: 32 })
            ]
          })
        })
      ]
    })
  })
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
  let allowanceService: AllowanceService
  let configService: ConfigService
  let entrypoints: Record<number, SmartContractConfig>
  let processorSafes: Record<number, Address>

  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, TransactionModule],
      controllers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    transactionService = app.get<TransactionService>(TransactionService)
    transactionMultisigTxParser = app.get<TransactionMultisigTxParser>(TransactionMultisigTxParser)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    relayerService = app.get<RelayerService>(RelayerService)
    accountService = app.get<AccountService>(AccountService)
    balanceService = app.get<BalanceService>(BalanceService)
    allowanceService = app.get<AllowanceService>(AllowanceService)
    configService = app.get<ConfigService>(ConfigService)
    entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
    processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('execSafenetTransaction', () => {
    it('should fail if the account is not found', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockRejectedValueOnce(new AccountNotFoundException(SAFE_ADDR))
      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(AccountNotFoundException)
    })

    it('should fail if the safe is not registered in the account', async () => {
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [{ chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }]
      })

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(SafeNotFoundException)
    })

    it('should fail if the transaction is not found in the transactions-service', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest
        .spyOn(safeTransactionService, 'getMultisigTransaction')
        .mockRejectedValueOnce(new Error('Transaction not found'))

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        new Error('Transaction not found')
      )
    })

    it('should fail if the transaction does not have the required number of confirmations', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest
        .spyOn(safeTransactionService, 'getMultisigTransaction')
        .mockResolvedValueOnce({ ...MULTISIG_TX, confirmations: [] })

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        SkipExecutionConfirmationMissingError
      )
    })

    it('should simulate the transaction without provisioning', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce({ debits: [], spends: [] })
      const simulationMock = makeSimulationResult()
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(simulationMock)

      const simulation = await transactionService.execSafenetTransaction(EXEC_TX_REQUEST, { dryRun: true })
      expect(simulation).toMatchObject(simulationMock)
    })

    it('should relay the transaction if they are no spend', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
        createMock<Safe>({
          chainId: DEST_CHAIN_ID,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce({ debits: [], spends: [] })
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(makeSimulationResult())
      const relayerSpy = jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(EXECUTION_HASH)

      const tx = await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

      expect(relayerSpy).toHaveBeenCalledWith({
        chainId: DEST_CHAIN_ID,
        safeAddress: processorSafes[DEST_CHAIN_ID],
        signerKey: expect.any(String),
        transactions: [
          {
            to: entrypoints[DEST_CHAIN_ID].address,
            value: '0',
            data: encodeSafenetTransaction({
              chainId: DEST_CHAIN_ID,
              multisigTx: MULTISIG_TX,
              spends: [],
              debits: [],
              records: [],
              tokens: {},
              liquidityProvider: zeroAddress
            })
          }
        ]
      })

      expect(tx).toMatchObject({
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
        liquidityProvider: zeroAddress,
        safeTx: {
          safe: SAFE_ADDR,
          chainId: DEST_CHAIN_ID,
          safeTxHash: SAFE_TX_HASH,
          to: MULTISIG_TX.to,
          value: BigInt(MULTISIG_TX.value),
          data: MULTISIG_TX.data as Hex,
          operation: MULTISIG_TX.operation.toString(),
          safeTxGas: BigInt(MULTISIG_TX.safeTxGas),
          baseGas: BigInt(MULTISIG_TX.baseGas),
          gasToken: MULTISIG_TX.gasToken,
          refundReceiver: MULTISIG_TX.refundReceiver as Address,
          signatures: expect.any(String)
        },
        spends: [],
        debits: [],
        records: [],
        status: 'SUBMITTED',
        fulfillmentTxHash: EXECUTION_HASH,
        attestationHash: null
      })
    })

    it('should fail due to a low USDC balance of the processor safe (liquidity pool) but persist the transaction in DB as FAILED', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
        createMock<Safe>({
          chainId: DEST_CHAIN_ID,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(SPENDS_AND_DEBITS)
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(makeSimulationResult())
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)

      await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

      const tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
      expect(tx).toMatchObject({
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
        liquidityProvider: zeroAddress,
        safeTx: {
          safe: SAFE_ADDR,
          chainId: DEST_CHAIN_ID,
          safeTxHash: SAFE_TX_HASH,
          to: MULTISIG_TX.to,
          value: BigInt(MULTISIG_TX.value),
          data: MULTISIG_TX.data as Hex,
          operation: MULTISIG_TX.operation.toString(),
          safeTxGas: BigInt(MULTISIG_TX.safeTxGas),
          baseGas: BigInt(MULTISIG_TX.baseGas),
          gasToken: MULTISIG_TX.gasToken,
          refundReceiver: MULTISIG_TX.refundReceiver as Address,
          signatures: expect.any(String)
        },
        spends: [],
        debits: [],
        records: [],
        status: 'FAILED',
        fulfillmentTxHash: null,
        fulfilledAt: null,
        attestationHash: null
      })
    })

    it('should fail if the transaction has already been processed', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
        createMock<Safe>({
          chainId: DEST_CHAIN_ID,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(SPENDS_AND_DEBITS)
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(makeSimulationResult())
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)

      // Execute the transaction and persist it in DB as FAILED
      await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

      // Try to execute the same transaction again
      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        TransactionAlreadyProcessedError
      )
    })

    it('should execute a Safenet transaction, create a settlement and persist both in DB', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValueOnce(
        createMock<Safe>({
          chainId: DEST_CHAIN_ID,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(SPENDS_AND_DEBITS)
      jest.spyOn(transactionService, 'simulateTransaction').mockResolvedValueOnce(makeSimulationResult())
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValue(100000000n)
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
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(EXECUTION_HASH)
      const spyOnAllowanceService = jest.spyOn(allowanceService, 'saveAllowanceSpender').mockResolvedValueOnce()

      await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

      const tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
      expect(tx).toMatchObject({
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
        liquidityProvider: LP_ADDR,
        safeTx: {
          safe: SAFE_ADDR,
          chainId: DEST_CHAIN_ID,
          safeTxHash: SAFE_TX_HASH,
          to: MULTISIG_TX.to,
          value: BigInt(MULTISIG_TX.value),
          data: MULTISIG_TX.data as Hex,
          operation: MULTISIG_TX.operation.toString(),
          safeTxGas: BigInt(MULTISIG_TX.safeTxGas),
          baseGas: BigInt(MULTISIG_TX.baseGas),
          gasToken: MULTISIG_TX.gasToken,
          refundReceiver: MULTISIG_TX.refundReceiver as Address,
          signatures: expect.any(String)
        },
        spends: SPENDS_AND_DEBITS.spends,
        debits: SPENDS_AND_DEBITS.debits,
        records: [],
        status: 'SUBMITTED',
        fulfillmentTxHash: EXECUTION_HASH,
        fulfilledAt: null,
        attestationHash: null
      })

      expect(spyOnAllowanceService).toHaveBeenCalledWith([
        {
          chainId: DEST_CHAIN_ID,
          token: USDC_ADDRESS,
          safe: SAFE_ADDR,
          spender: ALLOWANCE_SPENDER
        }
      ])
    })
  })
})
