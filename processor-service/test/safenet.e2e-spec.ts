import { HttpStatus, INestApplication } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import { CHAINS, mockRPCCall, randomHex, SafeService, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import request from 'supertest'
import { Hex } from 'viem'
import { padHex, zeroAddress } from 'viem'
import { Hash } from 'viem'

import { AppModule } from '../src/app.module'
import { DbModule } from '../src/libs/db/db.module'
import { EthereumERC20Service } from '../src/libs/ethereum/ethereum.erc20.service'
import { Event } from '../src/libs/ethereum/ethereum.service'
import { waitForJobToComplete } from '../src/libs/queue/queue.manager.spec'
import { TestConfigModule } from '../src/libs/test/test-config.module'
import { TestDbModule } from '../src/libs/test/test-db.module'
import { AccountService } from '../src/modules/account/account.service'
import { TransactionPersistence } from '../src/modules/persistence/transaction.persistence'
import { eth_blockNumber } from '../src/modules/status/status.controller.spec'
import { SafenetAttestationEventAbi, TransactionService } from '../src/modules/transaction/transaction.service'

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

const makeSafenetAttestationEvent = (safeTxHash: Hash) =>
  ({
    eventName: 'SafenetAttestation',
    address: zeroAddress, // EntryPoint address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(safeTxHash as Hex, { size: 32 }), randomHex()],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      attestationHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
      attestation: {
        entryPoint: '0x0000000000000000000000000000000000000000',
        timestamp: 1729228800n,
        safeTxHash: safeTxHash,
        spends: [],
        debits: [],
        records: []
      }
    }
  }) as Event<typeof SafenetAttestationEventAbi>

describe('SafenetController (e2e)', () => {
  let app: INestApplication
  let configService: ConfigService
  let accountService: AccountService
  let transactionService: TransactionService
  let transactionPersistence: TransactionPersistence
  let addTxToExecQueueSpy: jest.SpyInstance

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

    addTxToExecQueueSpy = jest.spyOn(transactionService, 'addTransactionToExecutionQueue')
  })

  const registerSafe = async ({ chainId, safeAddress }) => {
    await accountService.registerSafe({
      chainId,
      safeAddress
    })
  }

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  it('/about (GET)', async () => {
    const { status, body } = await request(app.getHttpServer()).get(`/about`)

    expect(status).toBe(HttpStatus.OK)
    expect(body).toMatchObject({
      name: '@safe-global/safenet-processor-service',
      version: expect.any(String),
      buildNumber: expect.any(String),
      config: {
        chains: [84532, 11155111, 11155420, 10200],
        guards: {
          '10200': '0xe777Da45d25a39D2425736e71a8aC55842B5b508',
          '84532': '0x865544E0599589BA604b0449858695937d571382',
          '11155111': '0x865544E0599589BA604b0449858695937d571382',
          '11155420': '0x865544E0599589BA604b0449858695937d571382'
        },
        tokens: {
          USDC: {
            '10200': '0x15b589aaF6Fb3f8F0DAB783F57a0e0B3AC31177a',
            '84532': '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
            '11155111': '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
            '11155420': '0x5fd84259d66Cd46123540766Be93DFE6D43130D7'
          },
          DAI: {
            '10200': '0xA916c50a541510C5400EF71E5419C766851b9D44',
            '84532': '0xE6F6e27c0BF1a4841E3F09d03D7D31Da8eAd0a27',
            '11155111': '0xB4F1737Af37711e9A5890D9510c9bB60e170CB0D',
            '11155420': '0x0091f4e75a03C11cB9be8E3717219005eb780D89'
          }
        },
        processors: {
          '10200': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD',
          '84532': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD',
          '11155111': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD',
          '11155420': '0x4298179e3Bf47B5F2D05A7C36f473bdC314319BD'
        }
      }
    })
  })

  it('/health (GET)', async () => {
    mockRPCCall('https://rpc_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
    mockRPCCall('https://rpc_base_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
    mockRPCCall('https://rpc_op_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
    mockRPCCall('https://rpc_op_gnosis_chiado.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)

    await request(app.getHttpServer())
      .get(`/health`)
      .expect(HttpStatus.OK)
      .expect({
        status: 'UP',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: { status: 'UP' },
            84532: { status: 'UP' },
            11155111: { status: 'UP' },
            11155420: { status: 'UP' }
          }
        }
      })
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
    const job = await addTxToExecQueueSpy.mock.results[0].value
    await waitForJobToComplete(job)

    // Check that the transaction is marked as SUBMITTED and all debits are marked as PENDING
    let tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
    expect(tx.status).toBe('SUBMITTED')
    expect(tx.debits?.every((d) => d.status === 'PENDING')).toBe(true)

    // Simulate the SafenetAttestation event
    await transactionService.onSafenetAttestation(DEST_CHAIN_ID, makeSafenetAttestationEvent(SAFE_TX_HASH))

    // Check that the transaction is marked as EXECUTED and all debits are marked as READY
    tx = await transactionPersistence.getBySafeTxHash(DEST_CHAIN_ID, SAFE_TX_HASH)
    expect(tx.status).toBe('EXECUTED')
    expect(tx.debits?.every((d) => d.status === 'READY')).toBe(true)

    // Settle on the source chain
    await request(app.getHttpServer())
      .post('/settlement/initPendingSettlements')
      .send()
      .expect(HttpStatus.OK)
      .expect({ count: 0 })
  })
})
