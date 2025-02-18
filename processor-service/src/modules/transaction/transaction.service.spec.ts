import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  Debit,
  hashSettlement,
  randomHex,
  SafeService,
  SafeTransactionService,
  Spend,
  Event,
  EthereumERC20Service,
  RelayerService,
  EntryPointAbi
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import { Job } from 'bullmq'
import { Address, Block, Hash, Hex, padHex, zeroAddress } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { BalanceService } from '../balance/balance.service'
import { SafeNotFoundException, TransactionNotFoundException } from '../persistence/persistence.error'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import {
  EventAlreadyProcessedError,
  ProcessorInsufficientBalanceError,
  SkipExecutionConfirmationMissingError
} from './transaction.error'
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
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const ATTESTATION_TIMESTAMP = 1729228800
const PROCESSOR_SAFE_ADDR = '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD'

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

const makeSafenetAttestationEvent = (chainId: number, safeTxHash: Hash, attestationHash: Hash) =>
  ({
    chainId,
    eventName: 'SafenetAttestation',
    address: zeroAddress, // EntryPoint address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(1710000000) }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(safeTxHash as Hex, { size: 32 }), randomHex()],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      attestationHash,
      attestation: {
        entryPoint: '0x0000000000000000000000000000000000000000',
        timestamp: BigInt(ATTESTATION_TIMESTAMP),
        safeTxHash: safeTxHash,
        liquidityProvider: PROCESSOR_SAFE_ADDR,
        safe: SAFE_ADDR,
        spends: SPENDS_AND_DEBITS.spends.map((spend) => ({
          token: spend.token,
          amount: spend.amount
        })),
        debits: SPENDS_AND_DEBITS.debits.map((debit) => ({
          chainId: BigInt(debit.chainId),
          token: debit.token,
          amount: debit.amount,
          safe: SAFE_ADDR,
          feeBeneficiary: debit.feeBeneficiary,
          feeAmount: debit.feeAmount
        })),
        records: []
      }
    }
  }) as Event<typeof EntryPointAbi, 'SafenetAttestation'>

describe('TransactionService', () => {
  let transactionService: TransactionService
  let transactionMultisigTxParser: TransactionMultisigTxParser
  let safeTransactionService: SafeTransactionService
  let ethereumERC20Service: EthereumERC20Service
  let transactionPersistence: TransactionPersistence
  let relayerService: RelayerService
  let accountService: AccountService
  let balanceService: BalanceService
  let configService: ConfigService
  let tokens: Record<string, Record<number, Address>>
  let settlementEngines: Record<number, SmartContractConfig>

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
    configService = app.get<ConfigService>(ConfigService)
    tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    settlementEngines = configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('addTransactionToExecutionQueue', () => {
    it('should add a transaction to the execution queue', async () => {
      const job = await transactionService.addTransactionToExecutionQueue(EXEC_TX_REQUEST)
      expect(job).toEqual(expect.any(Job))
    })
  })

  describe('execSafenetTransaction', () => {
    it('should fail if the transaction is not found in the transactions-service', async () => {
      jest
        .spyOn(safeTransactionService, 'getMultisigTransaction')
        .mockRejectedValueOnce(new Error('Transaction not found'))

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        new Error('Transaction not found')
      )
    })

    it('should fail if the transaction does not have the required number of confirmations', async () => {
      jest
        .spyOn(safeTransactionService, 'getMultisigTransaction')
        .mockResolvedValueOnce({ ...MULTISIG_TX, confirmations: [] })

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        SkipExecutionConfirmationMissingError
      )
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

    it('should relay the transaction if they are no spend', async () => {
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce({ debits: [], spends: [] })

      const relayerSpy = jest.spyOn(relayerService, 'relayEthTx').mockResolvedValueOnce(EXECUTION_HASH)

      const tx = await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

      expect(relayerSpy).toHaveBeenCalledWith({
        chainId: DEST_CHAIN_ID,
        to: SAFE_ADDR,
        value: 0n,
        data: SafeService.encodeSafeExecTransaction({
          to: MULTISIG_TX.to,
          value: BigInt(MULTISIG_TX.value),
          data: MULTISIG_TX.data as Hex,
          operation: MULTISIG_TX.operation,
          safeTxGas: BigInt(MULTISIG_TX.safeTxGas),
          baseGas: BigInt(MULTISIG_TX.baseGas),
          gasPrice: BigInt(MULTISIG_TX.gasPrice),
          gasToken: MULTISIG_TX.gasToken,
          refundReceiver: MULTISIG_TX.refundReceiver as Address,
          signatures: SafeService.encodeSafeSignatureBytesFromConfirmations(MULTISIG_TX.confirmations || [])
        })
      })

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

    it('should fail due to a low USDC balance of the processor safe (liquidity pool)', async () => {
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(SPENDS_AND_DEBITS)
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValueOnce(0n)

      await expect(transactionService.execSafenetTransaction(EXEC_TX_REQUEST)).rejects.toThrow(
        ProcessorInsufficientBalanceError
      )
    })

    it('should execute a Safenet transaction, create a settlement and persist both in DB', async () => {
      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValueOnce(MULTISIG_TX)
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValueOnce({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: SRC_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: DEST_CHAIN_ID, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
      jest.spyOn(transactionMultisigTxParser, 'parse').mockResolvedValueOnce(SPENDS_AND_DEBITS)
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValue(10000n)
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

      await transactionService.execSafenetTransaction(EXEC_TX_REQUEST)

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
    })
  })

  describe('onSafenetAttestation', () => {
    it('should fail if the transaction is not found in the DB', async () => {
      await expect(
        transactionService.onSafenetAttestation(
          makeSafenetAttestationEvent(SRC_CHAIN_ID, SAFE_TX_HASH, ATTESTATION_HASH)
        )
      ).rejects.toThrow(TransactionNotFoundException)
    })

    it('should fail if the transaction is not in SUBMITTED status', async () => {
      await transactionPersistence.store({
        safe: SAFE_ADDR,
        chainId: SRC_CHAIN_ID,
        liquidityProvider: PROCESSOR_SAFE_ADDR,
        safeTx: {
          safe: SAFE_ADDR,
          chainId: SRC_CHAIN_ID,
          safeTxHash: SAFE_TX_HASH,
          to: MULTISIG_TX.to,
          value: BigInt(MULTISIG_TX.value),
          data: MULTISIG_TX.data as Hex,
          operation: MULTISIG_TX.operation.toString() === '0' ? '0' : '1',
          safeTxGas: BigInt(MULTISIG_TX.safeTxGas),
          baseGas: BigInt(MULTISIG_TX.baseGas),
          gasPrice: BigInt(MULTISIG_TX.gasPrice),
          gasToken: MULTISIG_TX.gasToken,
          refundReceiver: MULTISIG_TX.refundReceiver as Address,
          signatures: '0x'
        },
        spends: SPENDS_AND_DEBITS.spends,
        debits: SPENDS_AND_DEBITS.debits,
        records: [],
        status: 'EXECUTED',
        fulfillmentTxHash: EXECUTION_HASH
      })

      await expect(
        transactionService.onSafenetAttestation(
          makeSafenetAttestationEvent(SRC_CHAIN_ID, SAFE_TX_HASH, ATTESTATION_HASH)
        )
      ).rejects.toThrow(EventAlreadyProcessedError)
    })

    it('should sucesfully receive a SafenetAttestation event', async () => {
      // Insert a transaction like it was executed by transactionService.execSafenetTransaction
      await transactionPersistence.store({
        safe: SAFE_ADDR,
        chainId: SRC_CHAIN_ID,
        liquidityProvider: PROCESSOR_SAFE_ADDR,
        safeTx: {
          safe: SAFE_ADDR,
          chainId: SRC_CHAIN_ID,
          safeTxHash: SAFE_TX_HASH,
          to: MULTISIG_TX.to,
          value: BigInt(MULTISIG_TX.value),
          data: MULTISIG_TX.data as Hex,
          operation: MULTISIG_TX.operation.toString() === '0' ? '0' : '1',
          safeTxGas: BigInt(MULTISIG_TX.safeTxGas),
          baseGas: BigInt(MULTISIG_TX.baseGas),
          gasPrice: BigInt(MULTISIG_TX.gasPrice),
          gasToken: MULTISIG_TX.gasToken,
          refundReceiver: MULTISIG_TX.refundReceiver as Address,
          signatures: '0x'
        },
        spends: SPENDS_AND_DEBITS.spends,
        debits: SPENDS_AND_DEBITS.debits,
        records: [],
        status: 'SUBMITTED',
        fulfillmentTxHash: EXECUTION_HASH
      })

      // Similate event being received by the processor
      await transactionService.onSafenetAttestation(
        makeSafenetAttestationEvent(SRC_CHAIN_ID, SAFE_TX_HASH, ATTESTATION_HASH)
      )

      const tx = await transactionPersistence.getBySafeTxHash(SRC_CHAIN_ID, SAFE_TX_HASH)
      expect(tx).toMatchObject({
        status: 'EXECUTED',
        attestationHash: ATTESTATION_HASH,
        fulfilledAt: new Date(ATTESTATION_TIMESTAMP * 1000)
      })
      expect(
        tx.debits?.every((debit) => {
          const expectedHash = hashSettlement({
            chainId: debit.chainId,
            settlement: {
              attestationHash: ATTESTATION_HASH,
              attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP),
              debitIndex: 0n,
              debit: {
                amount: debit.amount,
                chainId: debit.chainId,
                feeAmount: debit.feeAmount,
                feeBeneficiary: debit.feeBeneficiary,
                index: debit.index,
                safe: tx.safe,
                token: tokens[debit.token][debit.chainId]
              },
              liquidityProvider: tx.liquidityProvider
            },
            settlementEngineAddress: settlementEngines[debit.chainId].address
          })
          return debit.status === 'READY' && debit.settlementHash === expectedHash
        })
      ).toBe(true)
    })
  })
})
