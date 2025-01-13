import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import { CHAINS, randomHex, SafeService, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import request from 'supertest'
import { Block, Hex } from 'viem'
import { padHex, zeroAddress } from 'viem'
import { Hash } from 'viem'

import { AppModule } from '../src/app.module'
import { DbModule } from '../src/libs/db/db.module'
import { EthereumERC20Service } from '../src/libs/ethereum/ethereum.erc20.service'
import { EthereumService, Event } from '../src/libs/ethereum/ethereum.service'
import { waitForJobToComplete } from '../src/libs/queue/queue.manager.utils'
import { TestConfigModule } from '../src/libs/test/test-config.module'
import { TestDbModule } from '../src/libs/test/test-db.module'
import { AccountService } from '../src/modules/account/account.service'
import { TransactionPersistence } from '../src/modules/persistence/transaction.persistence'
import { RelayerService } from '../src/modules/relayer/relayer.service'
import { SettlementEngineAbi, SettlementService } from '../src/modules/settlement/settlement.service'
import { EntryPointAbi, TransactionService } from '../src/modules/transaction/transaction.service'

const SRC_CHAIN_ID = CHAINS.SEPOLIA
const DEST_CHAIN_ID = CHAINS.BASE_SEPOLIA
const USDC_ADDRESS_SEPOLIA = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'
const USDC_ADDRESS_BASE_SEPOLIA = '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
const DAI_ADDRESS_SEPOLIA = '0xB4F1737Af37711e9A5890D9510c9bB60e170CB0D'
const DAI_ADDRESS_BASE_SEPOLIA = '0xE6F6e27c0BF1a4841E3F09d03D7D31Da8eAd0a27'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'
const EXEC_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const SETTLEMENT_INIT_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const SETTLEMENT_INIT_BLOCK_TIME = 1715000000
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const ATTESTATION_TIMESTAMP = 1729228800

const PENDING_MULTISIG_TX = {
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
  executionDate: null,
  submissionDate: '2024-09-24T13:56:30.241579Z',
  modified: '2024-09-24T13:56:30.287748Z',
  blockNumber: null,
  transactionHash: null,
  safeTxHash: SAFE_TX_HASH,
  proposer: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
  executor: null,
  isExecuted: false,
  isSuccessful: null,
  ethGasPrice: null,
  maxFeePerGas: null,
  maxPriorityFeePerGas: null,
  gasUsed: null,
  fee: null,
  origin: 'safenet',
  dataDecoded: {
    method: 'transfer',
    parameters: [
      {
        name: 'to',
        type: 'address',
        value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
      },
      {
        name: 'value',
        type: 'uint256',
        value: '10000'
      }
    ]
  },
  confirmationsRequired: 1,
  confirmations: [
    {
      owner: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
      submissionDate: '2024-09-24T13:56:30.287748Z',
      transactionHash: null,
      signature:
        '0x45974d6041b53f61a2e28b8489ce3399b74c7cfffd818280d62e82047dd4834a0acdcd6e1ff27d7423ec3547bd2d43a1d1db853978dbe27c3abfd6d74295d6c820',
      signatureType: 'ETH_SIGN'
    }
  ],
  trusted: true,
  signatures: null
}

const makeSafenetAttestationEvent = (chainId: number, safeTxHash: Hash) =>
  ({
    chainId,
    eventName: 'SafenetAttestation',
    address: zeroAddress, // EntryPoint address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(1729228800) }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(safeTxHash as Hex, { size: 32 }), randomHex()],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      attestationHash: ATTESTATION_HASH,
      attestation: {
        entryPoint: '0x0000000000000000000000000000000000000000',
        timestamp: BigInt(ATTESTATION_TIMESTAMP),
        safeTxHash: safeTxHash,
        spends: [],
        debits: [],
        records: []
      }
    }
  }) as Event<typeof EntryPointAbi, 'SafenetAttestation'>

const makeSettlementInitEvent = (chainId: number) =>
  ({
    chainId,
    eventName: 'SettlementInit',
    address: zeroAddress, // SettlementEngine address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(SETTLEMENT_INIT_BLOCK_TIME) }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(ATTESTATION_HASH as Hex, { size: 32 }), randomHex()],
    transactionHash: SETTLEMENT_INIT_TX_HASH,
    transactionIndex: 50,
    args: {
      settlementHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
      settlement: {
        attestationHash: ATTESTATION_HASH,
        attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP),
        debitIndex: BigInt(0),
        debit: {
          chainId: BigInt(CHAINS.CHIADO),
          safe: SAFE_ADDR,
          token: USDC_ADDRESS_SEPOLIA,
          amount: 1000n,
          feeBeneficiary: zeroAddress,
          feeAmount: 0n
        }
      }
    }
  }) as Event<typeof SettlementEngineAbi, 'SettlementInit'>

describe('SafenetController (e2e)', () => {
  let app: INestApplication
  let configService: ConfigService
  let accountService: AccountService
  let transactionService: TransactionService
  let transactionPersistence: TransactionPersistence
  let settlementService: SettlementService
  let ethereumService: EthereumService
  let relayerService: RelayerService
  let addTxToExecQueueSpy: jest.SpyInstance
  let addToSettlementQueueSpy: jest.SpyInstance

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideModule(ConfigModule)
      .useModule(TestConfigModule)
      .overrideModule(DbModule)
      .useModule(TestDbModule)
      .overrideProvider(EthereumERC20Service)
      .useValue({
        getToken: ({ token }) => {
          if ([DAI_ADDRESS_SEPOLIA, DAI_ADDRESS_BASE_SEPOLIA].includes(token)) {
            return {
              address: token,
              name: 'DAI',
              symbol: 'DAI',
              decimals: 6
            }
          } else if ([USDC_ADDRESS_SEPOLIA, USDC_ADDRESS_BASE_SEPOLIA].includes(token)) {
            return {
              address: token,
              name: 'USDC',
              symbol: 'USDC',
              decimals: 6
            }
          }
          throw new Error('Undefined token')
        },
        async getBalance({ token, account, chainId }) {
          if (account.toLowerCase() === configService.get(`processors.safes.${chainId}`).toLowerCase()) {
            return 10000000n ** 18n
          }

          if ([DAI_ADDRESS_SEPOLIA, DAI_ADDRESS_BASE_SEPOLIA].includes(token)) {
            return 500000000000000000000n // 500.000000 DAI
          } else if ([USDC_ADDRESS_SEPOLIA].includes(token)) {
            return 1000000000n // 1000.000000 USDC
          }
          return 0n
        },
        getAllowance: () => Promise.resolve(1000000000n) // 1000.000000 USDC
      })
      .overrideProvider(SafeService)
      .useValue({
        createSafeTransaction: () => {},
        signSafeTransaction: () => {},
        executeSafeTransaction: () => EXEC_HASH
      })
      .overrideProvider(SafeTransactionService)
      .useValue({
        loadSafe: ({ safeAddress }) =>
          Promise.resolve({
            address: safeAddress,
            owners: ['0x0000000000000000000000000000000000000001'],
            threshold: 1,
            nonce: 0,
            version: '1.3.0',
            guard: GUARD_ADDR
          }),
        getMultisigTransaction: () => {
          return PENDING_MULTISIG_TX
        },
        getPendingMultisigTransactions: ({ chainId }) => {
          if (chainId === CHAINS.BASE_SEPOLIA) {
            return {
              count: 1,
              results: [PENDING_MULTISIG_TX]
            }
          }
          return {
            count: 0,
            results: []
          }
        }
      })
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    configService = app.get<ConfigService>(ConfigService)
    accountService = app.get<AccountService>(AccountService)
    transactionService = app.get<TransactionService>(TransactionService)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    settlementService = app.get<SettlementService>(SettlementService)
    ethereumService = app.get<EthereumService>(EthereumService)
    relayerService = app.get<RelayerService>(RelayerService)

    addTxToExecQueueSpy = jest.spyOn(transactionService, 'addTransactionToExecutionQueue')
    addToSettlementQueueSpy = jest.spyOn(settlementService, 'addToSettlementQueue')
  })

  const registerSafe = async ({ chainId, safeAddress }) => {
    // Skip storage proof check
    jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValue()

    await accountService.registerSafe({
      chainId,
      safeAddress
    })
  }

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  it('/account/:safe (GET)', async () => {
    await registerSafe({ chainId: SRC_CHAIN_ID, safeAddress: SAFE_ADDR })
    await registerSafe({ chainId: DEST_CHAIN_ID, safeAddress: SAFE_ADDR })
    await request(app.getHttpServer())
      .get(`/account/${SAFE_ADDR}`)
      .expect(HttpStatus.OK)
      .expect({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          {
            chainId: SRC_CHAIN_ID,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          },
          {
            chainId: DEST_CHAIN_ID,
            address: SAFE_ADDR,
            guard: GUARD_ADDR
          }
        ]
      })
  })

  it('/account/:safe (GET) - BAD REQUEST', async () => {
    await request(app.getHttpServer()).get(`/account/invalid`).expect(HttpStatus.BAD_REQUEST)
  })

  it('/balance/:safe (GET)', async () => {
    await registerSafe({ chainId: SRC_CHAIN_ID, safeAddress: SAFE_ADDR })
    await registerSafe({ chainId: DEST_CHAIN_ID, safeAddress: SAFE_ADDR })

    // Get balance before having a processing safenet transaction
    await request(app.getHttpServer())
      .get(`/balances/${SAFE_ADDR}`)
      .expect(HttpStatus.OK)
      .expect({ USDC: '1000000000', DAI: '1000000000000000000000' })

    // Execute a job to find and create a processing safenet transaction
    await request(app.getHttpServer())
      .post(`/tx/findAndEnqueuePendingMultisigTransactionsForExecution`)
      .send()
      .expect(HttpStatus.OK)

    // Wait for the job to be processed
    const job = await addTxToExecQueueSpy.mock.results[0].value
    await waitForJobToComplete(job)

    // Recall get balance
    await request(app.getHttpServer())
      .get(`/balances/${SAFE_ADDR}`)
      .expect(HttpStatus.OK)
      .expect({ USDC: '999990000', DAI: '1000000000000000000000' })
  })

  it('/tx/simulate/:chainId (POST)', async () => {
    await registerSafe({ chainId: SRC_CHAIN_ID, safeAddress: SAFE_ADDR })
    await registerSafe({ chainId: DEST_CHAIN_ID, safeAddress: SAFE_ADDR })

    // Simulate a transaction
    await request(app.getHttpServer())
      .post(`/tx/simulate/${DEST_CHAIN_ID}`)
      .send(PENDING_MULTISIG_TX)
      .expect(HttpStatus.OK)
      .expect({ hasError: false, hasPending: false, results: [] })
  })

  it('Safenet lifecycle', async () => {
    await registerSafe({ chainId: SRC_CHAIN_ID, safeAddress: SAFE_ADDR })
    await registerSafe({ chainId: DEST_CHAIN_ID, safeAddress: SAFE_ADDR })

    // Find pending transaction and execute it through Safenet on the destination chain
    await request(app.getHttpServer())
      .post(`/tx/findAndEnqueuePendingMultisigTransactionsForExecution`)
      .send()
      .expect(HttpStatus.OK)

    // Wait for the job to be processed
    const jobFulfillment = await addTxToExecQueueSpy.mock.results[0].value
    await waitForJobToComplete(jobFulfillment)

    // Check that the transaction is marked as SUBMITTED and all debits are marked as PENDING
    let tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
    expect(tx.status).toBe('SUBMITTED')
    expect(tx.debits?.every((d) => d.status === 'PENDING')).toBe(true)

    // Simulate the SafenetAttestation event
    await transactionService.onSafenetAttestation(makeSafenetAttestationEvent(DEST_CHAIN_ID, SAFE_TX_HASH))

    // Check that the transaction is marked as EXECUTED and all debits are marked as READY
    tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
    expect(tx.status).toBe('EXECUTED')
    expect(tx.attestationHash).toBe(ATTESTATION_HASH)
    expect(tx.fulfilledAt).toEqual(new Date(ATTESTATION_TIMESTAMP * 1000))
    expect(tx.debits?.every((d) => d.status === 'READY')).toBe(true)

    // Mock necessary services
    jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_INIT_TX_HASH)
    jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValueOnce(100000000000000000n)

    // Settle on the source chain
    await request(app.getHttpServer()).post('/settlement/initPendingSettlements').send().expect(HttpStatus.OK)

    // Check that the settlement job was added to the queue
    expect(addToSettlementQueueSpy).toHaveBeenCalledTimes(1)
    const jobSettlementInit = await addToSettlementQueueSpy.mock.results[0].value
    await waitForJobToComplete(jobSettlementInit)

    // Simulate the SettlementInit event
    await settlementService.onSettlementInit(makeSettlementInitEvent(SRC_CHAIN_ID))

    // Check that the debit is INITIATED
    tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
    expect(tx.debits?.every((d) => d.status === 'INITIATED')).toBe(true)
    expect(tx.debits?.every((d) => d.initTxHash === SETTLEMENT_INIT_TX_HASH)).toBe(true)
    expect(tx.debits?.every((d) => d.initAt?.getTime() === SETTLEMENT_INIT_BLOCK_TIME * 1000)).toBe(true)
  })
})
