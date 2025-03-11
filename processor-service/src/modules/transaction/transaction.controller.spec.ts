import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  EthereumERC20Service,
  SafeTransactionService,
  EthereumService,
  randomHex,
  generateAccount,
  SAFE_VERSION,
  TransactionNotFoundError,
  SafeNotDeployedError,
  Safe,
  SafeService
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import { SmartContractConfig } from 'src/libs/config/config.schema'
import supertest from 'supertest'
import { Block, Hex, zeroAddress } from 'viem'
import { Address } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { BalanceService } from '../balance/balance.service'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SimulationService } from '../simulation/simulation.service'
import { TenderlySimulation } from '../simulation/simulation.types'
import { generateOverrides } from '../simulation/simulation.util'
import { mapSimulationResult } from './dto/simulation.dto'
import { TransactionModule } from './transaction.module'
import { FEE_BENEFICIARY } from './transaction.multisigtx.parser'

const CHAIN_ID_BASE_SEPOLIA = CHAINS.BASE_SEPOLIA
const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const makePendingMultisigTx = (): SafeMultisigTransactionResponse => ({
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
  safeTxHash: '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937',
  proposer: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
  isExecuted: false,
  origin: 'safenet',
  confirmationsRequired: 1,
  confirmations: [],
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
        value: generateAccount().address
      },
      {
        name: 'amount',
        type: 'uint256',
        value: '10000'
      }
    ]
  }
})

describe('TransactionController', () => {
  let ethereumERC20Service: EthereumERC20Service
  let ethereumService: EthereumService
  let accountService: AccountService
  let allowanceService: AllowanceService
  let balanceService: BalanceService
  let simulationService: SimulationService
  let safeTransactionService: SafeTransactionService
  let safeService: SafeService
  let configService: ConfigService
  let app: INestApplication
  let processorSafes: Record<number, string>
  let transactionPersistence: TransactionPersistence
  let settlementPersistence: SettlementPersistence
  let tokens: Record<string, Record<number, Address>>
  let entrypoints: Record<number, SmartContractConfig>

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, TransactionModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    ethereumERC20Service = app.get(EthereumERC20Service)
    ethereumService = app.get(EthereumService)
    accountService = app.get<AccountService>(AccountService)
    allowanceService = app.get<AllowanceService>(AllowanceService)
    balanceService = app.get<BalanceService>(BalanceService)
    simulationService = app.get<SimulationService>(SimulationService)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    safeService = app.get<SafeService>(SafeService)
    configService = app.get<ConfigService>(ConfigService)
    processorSafes = configService.getOrThrow<Record<number, string>>('processors.safes')
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
    tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('POST /tx/simulate/:chainId', () => {
    beforeEach(() => {
      jest.spyOn(balanceService, 'getUserBalanceByToken').mockResolvedValueOnce({
        total: 1000000000n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 1000000000n,
            balance: 1000000000n,
            pendingSettlements: 0n,
            allowances: 0n
          },
          [CHAIN_ID_BASE_SEPOLIA]: {
            address: '0x0000000000000000000000000000000000000000',
            total: 0n,
            balance: 0n,
            pendingSettlements: 0n,
            allowances: 0n
          }
        }
      })

      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // balance on Sepolia
        .mockResolvedValueOnce(0n) // balance on Base Sepolia

      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(42069n)
      jest.spyOn(ethereumService, 'getBlock').mockResolvedValue(
        createMock<Block>({
          number: 42069n,
          gasLimit: 30_000_000n
        })
      )
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValue({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: CHAIN_ID_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: CHAIN_ID_BASE_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })
    })

    it('should return an error if the account is not found', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockRejectedValue(new AccountNotFoundException(SAFE_ADDR))

      await supertest(app.getHttpServer())
        .post(`/tx/simulate/${CHAIN_ID_SEPOLIA}`)
        .send({
          safe: SAFE_ADDR,
          safeTxHash: randomHex()
        })
        .expect(HttpStatus.NOT_FOUND)
        .expect(({ body }) => {
          expect(body).toEqual({
            statusCode: HttpStatus.NOT_FOUND,
            message: 'Account not found'
          })
        })
    })

    it('should return an error if the safeTxHash does not exist', async () => {
      const randomHash = randomHex()
      jest
        .spyOn(safeTransactionService, 'getMultisigTransaction')
        .mockRejectedValue(new TransactionNotFoundError(CHAIN_ID_SEPOLIA, randomHash))

      await supertest(app.getHttpServer())
        .post(`/tx/simulate/${CHAIN_ID_SEPOLIA}`)
        .send({
          safe: SAFE_ADDR,
          safeTxHash: randomHash
        })
        .expect(HttpStatus.NOT_FOUND)
        .expect(({ body }) => {
          expect(body).toEqual({
            statusCode: HttpStatus.NOT_FOUND,
            message: 'Safe Transaction not found'
          })
        })
    })

    it('should return an error if the safe does not exist', async () => {
      const safeTx = makePendingMultisigTx()

      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValue(safeTx)
      jest
        .spyOn(safeTransactionService, 'loadSafe')
        .mockRejectedValue(new SafeNotDeployedError(CHAIN_ID_SEPOLIA, SAFE_ADDR))

      await supertest(app.getHttpServer())
        .post(`/tx/simulate/${CHAIN_ID_SEPOLIA}`)
        .send({
          safe: SAFE_ADDR,
          safeTxHash: safeTx.safeTxHash
        })
        .expect(HttpStatus.NOT_FOUND)
        .expect(({ body }) => {
          expect(body).toEqual({
            statusCode: HttpStatus.NOT_FOUND,
            message: 'Safe not deployed'
          })
        })
    })

    it('should return a succesful safenet tx simulation result (no provisioning)', async () => {
      const owners = [generateAccount<Address>().address, generateAccount<Address>().address] as Address[]
      const safeTx = makePendingMultisigTx()

      jest.spyOn(safeTransactionService, 'getMultisigTransaction').mockResolvedValue(safeTx)
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        owners,
        address: SAFE_ADDR,
        chainId: CHAIN_ID_SEPOLIA,
        fallbackHandler: generateAccount().address,
        guard: GUARD_ADDR,
        modules: [generateAccount().address],
        nonce: 0,
        singleton: generateAccount().address,
        threshold: 1,
        version: SAFE_VERSION
      })

      // We do not want to test the actual simulation, therefore we can return some wrong data here
      const mockSimulation = {
        contracts: [],
        generated_access_list: [],
        simulation: {
          id: '0000-1234-5678-0000',
          access_list: null,
          block_number: 1000,
          gas_price: '0',
          created_at: new Date(Date.now()),
          from: zeroAddress,
          gas: 0,
          input: randomHex(),
          method: 'executeSafenetAction',
          network_id: CHAIN_ID_SEPOLIA.toString(),
          owner_id: '123',
          project_id: '234',
          queue_origin: '',
          status: true,
          to: zeroAddress,
          transaction_index: 0,
          value: '0'
        },
        transaction: createMock<TenderlySimulation['transaction']>({
          call_trace: [{ input: randomHex() }]
        })
      }
      const simulationSpy = jest.spyOn(simulationService, 'simulateTransaction').mockResolvedValue(mockSimulation)

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValue(10000000000n)

      jest.spyOn(ethereumService, 'getCode').mockResolvedValueOnce(undefined)

      const response = await supertest(app.getHttpServer())
        .post(`/tx/simulate/${CHAIN_ID_SEPOLIA}`)
        .send({
          safe: SAFE_ADDR,
          safeTxHash: safeTx.safeTxHash
        })
        .expect(HttpStatus.OK)

      expect(response.body).toMatchObject({
        simulation: mapSimulationResult(mockSimulation).simulation,
        transaction: {
          call_trace: mockSimulation.transaction.call_trace
        }
      })

      expect(simulationSpy).toHaveBeenCalledWith({
        to: entrypoints[CHAIN_ID_SEPOLIA].address,
        input: expect.any(String),
        from: processorSafes[CHAIN_ID_SEPOLIA],
        gas: 30_000_000,
        gas_price: '0',
        network_id: CHAIN_ID_SEPOLIA.toString(),
        state_objects: {
          [SAFE_ADDR]: {
            storage: generateOverrides({
              nonce: safeTx.nonce,
              threshold: 1,
              approvedHashes: [
                {
                  owner: owners[0],
                  safeTxHash: safeTx.safeTxHash as Hex
                }
              ]
            })
          }
        },
        save: true,
        save_if_fails: true
      })
    })
  })

  describe('/tx/details', () => {
    it('should return 404 if no transaction found', async () => {
      await supertest(app.getHttpServer())
        .get(`/tx/details/${CHAIN_ID_BASE_SEPOLIA}/${randomHex({ size: 32 })}`)
        .expect(HttpStatus.NOT_FOUND)

      await supertest(app.getHttpServer())
        .get(`/tx/settlement/${CHAIN_ID_BASE_SEPOLIA}/${randomHex({ size: 32 })}/details`)
        .expect(HttpStatus.NOT_FOUND)
    })

    it('should return mapped transaction details for existing hashes', async () => {
      // Mock necessary services
      jest.spyOn(safeService, 'loadSafe').mockResolvedValue(
        createMock<Safe>({
          chainId: CHAINS.SEPOLIA,
          address: SAFE_ADDR
        })
      )
      jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValue()
      jest.spyOn(allowanceService, 'loadPastAllowancesSpenders').mockResolvedValue([])

      await accountService.registerSafe({
        chainId: CHAINS.SEPOLIA,
        safeAddress: SAFE_ADDR,
        blockNumber: BigInt(1704067200)
      })
      await accountService.registerSafe({
        chainId: CHAINS.BASE_SEPOLIA,
        safeAddress: SAFE_ADDR,
        blockNumber: BigInt(1704067200)
      })

      const mockSafeTxHash = randomHex({ size: 32 })

      const storedTx = await transactionPersistence.store({
        status: 'SUBMITTED',
        fulfillmentTxHash: randomHex({ size: 32 }),
        chainId: CHAINS.SEPOLIA,
        debits: [
          {
            chainId: CHAINS.BASE_SEPOLIA,
            amount: 420n,
            feeAmount: 0n,
            feeBeneficiary: FEE_BENEFICIARY,
            index: 0,
            safe: SAFE_ADDR,
            token: 'USDC'
          }
        ],
        spends: [
          {
            amount: 420n,
            token: 'USDC'
          }
        ],

        liquidityProvider: generateAccount().address,
        records: [],
        safe: SAFE_ADDR,
        safeTx: {
          baseGas: 0n,
          gasPrice: 0n,
          gasToken: zeroAddress,
          data: '0x',
          operation: '0',
          refundReceiver: zeroAddress,
          safe: SAFE_ADDR,
          safeTxGas: 0n,
          safeTxHash: mockSafeTxHash,
          signatures: randomHex({ size: 65 }),
          to: randomHex({ size: 20 }),
          value: 0n,
          chainId: CHAINS.SEPOLIA
        }
      })

      let result = await supertest(app.getHttpServer())
        .get(`/tx/details/${CHAINS.SEPOLIA}/${mockSafeTxHash}`)
        .expect(HttpStatus.OK)

      expect(result.body).toEqual({
        status: 'SUBMITTED',
        fulfillmentTxHash: expect.any(String),
        fulfilledAt: null,
        debits: [
          {
            chainId: CHAINS.BASE_SEPOLIA,
            amount: '420',
            feeAmount: '0',
            feeBeneficiary: FEE_BENEFICIARY,
            safe: SAFE_ADDR,
            status: 'PENDING',
            token: tokens['USDC'][CHAINS.BASE_SEPOLIA],
            index: 0,
            settlementHash: null,
            executedAt: null,
            executionTxHash: null,
            initAt: null,
            initTxHash: null
          }
        ],
        spends: [
          {
            token: tokens['USDC'][CHAINS.SEPOLIA],
            amount: '420'
          }
        ],
        records: [],
        safe: SAFE_ADDR,
        chainId: CHAINS.SEPOLIA,
        safeTxHash: mockSafeTxHash,
        liquidityProvider: storedTx.liquidityProvider
      })
      const mockAttestationHash = randomHex({ size: 32 })
      const mockSettlementHash = randomHex({ size: 32 })
      const mockExecutionHash = randomHex({ size: 32 })

      const mockInitHash = randomHex({ size: 32 })

      await transactionPersistence.markAsExecuted(storedTx.id, mockAttestationHash, new Date(Date.now()))
      await settlementPersistence.addSettlementHash(storedTx.debits![0].id, mockSettlementHash)
      await settlementPersistence.markAsInitiated(storedTx.debits![0].id, {
        initAt: new Date(Date.now()),
        initTxHash: mockInitHash
      })
      await settlementPersistence.markAsExecuted(storedTx.debits![0].id, {
        executionTxHash: mockExecutionHash,
        executedAt: new Date(Date.now())
      })

      result = await supertest(app.getHttpServer())
        .get(`/tx/settlement/${CHAIN_ID_BASE_SEPOLIA}/${mockExecutionHash}/details`)
        .expect(HttpStatus.OK)
      expect(result.body).toEqual({
        status: 'EXECUTED',
        fulfillmentTxHash: expect.any(String),
        fulfilledAt: expect.any(String),
        debits: [
          {
            chainId: CHAINS.BASE_SEPOLIA,
            amount: '420',
            feeAmount: '0',
            feeBeneficiary: FEE_BENEFICIARY,
            safe: SAFE_ADDR,
            status: 'EXECUTED',
            token: tokens['USDC'][CHAINS.BASE_SEPOLIA],
            index: 0,
            settlementHash: mockSettlementHash,
            executedAt: expect.any(String),
            executionTxHash: mockExecutionHash,
            initAt: expect.any(String),
            initTxHash: mockInitHash
          }
        ],
        spends: [
          {
            token: tokens['USDC'][CHAINS.SEPOLIA],
            amount: '420'
          }
        ],
        records: [],
        safe: SAFE_ADDR,
        chainId: CHAINS.SEPOLIA,
        safeTxHash: mockSafeTxHash,
        liquidityProvider: storedTx.liquidityProvider
      })
    })
  })
})
