import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  generateAccount,
  EthereumERC20Service,
  EthereumService,
  randomHex
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import supertest from 'supertest'
import { Hex, zeroAddress } from 'viem'
import { Address } from 'viem'
import { signMessage } from 'viem/accounts'

import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { BalanceService } from '../balance/balance.service'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SimulationResultStatus } from './dto/simulation.dto'
import { TransactionModule } from './transaction.module'
import { FEE_BENEFICIARY } from './transaction.multisigtx.parser'

const CHAIN_ID_BASE_SEPOLIA = CHAINS.BASE_SEPOLIA
const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const makePendingMultisigTx = (address: Address): SafeMultisigTransactionResponse => ({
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
        value: address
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
  let balanceService: BalanceService
  let app: INestApplication
  let transactionPersistence: TransactionPersistence
  let configService: ConfigService
  let tokens: Record<string, Record<number, Address>>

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
    balanceService = app.get<BalanceService>(BalanceService)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    configService = app.get<ConfigService>(ConfigService)
    tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  })

  afterEach(async () => {
    // Safety mechanism to make sure we don't have any mocks left over
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await app.close()
  })

  describe('POST /tx/simulate/:chainId', () => {
    beforeEach(() => {
      jest.spyOn(balanceService, 'getTokenBalanceBreakdown').mockResolvedValueOnce({
        availableBalance: 1000000000n,
        breakdown: {
          [CHAIN_ID_SEPOLIA]: 1000000000n,
          [CHAIN_ID_BASE_SEPOLIA]: 0n
        },
        pendingPayment: 0n
      })

      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // balance on Sepolia
        .mockResolvedValueOnce(0n) // balance on Base Sepolia
    })

    it('should return an empty safenet tx simulation result if no guarantees are enabled', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValue({
        handle: SAFE_ADDR,
        guarantees: [],
        safes: [
          { chainId: CHAIN_ID_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: CHAIN_ID_BASE_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))

      await supertest(app.getHttpServer())
        .post(`/tx/simulate/${CHAIN_ID_SEPOLIA}`)
        .send(makePendingMultisigTx('0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'))
        .expect(HttpStatus.OK)
        .expect({
          hasError: false,
          hasPending: false,
          results: []
        })
    })

    it('should return a succesful safenet tx simulation result with guarantees enabled', async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValue({
        handle: SAFE_ADDR,
        guarantees: [
          {
            // Note: legacy code - should be a guarantee address
            guarantee: 'no_delegatecall',
            activeAfter: new Date('2100-01-01'),
            inactiveAfter: new Date('2100-01-01')
          },
          {
            guarantee: 'recipient_signature',
            activeAfter: new Date('2100-01-01'),
            inactiveAfter: new Date('2100-01-01')
          },
          {
            guarantee: 'no_contract_recipient',
            activeAfter: new Date('2100-01-01'),
            inactiveAfter: new Date('2100-01-01')
          }
        ],
        safes: [
          { chainId: CHAIN_ID_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR },
          { chainId: CHAIN_ID_BASE_SEPOLIA, address: SAFE_ADDR, guard: GUARD_ADDR }
        ]
      })

      jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => ({
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }))
      jest.spyOn(ethereumERC20Service, 'getBalance').mockResolvedValue(10000000000n)

      jest.spyOn(ethereumService, 'getCode').mockResolvedValueOnce(undefined)

      const { address, privateKey } = generateAccount()
      const request = makePendingMultisigTx(address)

      const recipientSignature = await signMessage({
        message: { raw: request.safeTxHash as Hex },
        privateKey: privateKey as Hex
      })

      const response = await supertest(app.getHttpServer())
        .post(`/tx/simulate/${CHAIN_ID_BASE_SEPOLIA}`)
        .send({
          ...request,
          confirmations: [
            ...(request.confirmations || []),
            {
              owner: address,
              signature: recipientSignature,
              signatureType: 'ETH_SIGN'
            }
          ]
        })
        .expect(HttpStatus.OK)

      expect(response.body).toMatchObject({
        hasError: false,
        hasPending: true,
        results: [
          {
            guarantee: 'no_delegatecall',
            status: SimulationResultStatus.success
          },
          {
            guarantee: 'recipient_signature',
            status: SimulationResultStatus.pending,
            metadata: {
              id: expect.any(String),
              link: expect.any(String)
            }
          },
          {
            guarantee: 'no_contract_recipient',
            status: SimulationResultStatus.success
          }
        ]
      })
    })
  })

  describe('/tx/details', () => {
    it('should return 404 if no transaction found', () => {
      supertest(app.getHttpServer())
        .get(`/tx/details/${CHAIN_ID_BASE_SEPOLIA}/${randomHex({ size: 32 })}`)
        .expect(HttpStatus.NOT_FOUND)
    })

    it('should return mapped transaction details for existing hashes', async () => {
      // Create fake account and transaction
      jest.spyOn(accountService, 'checkAccountStorageProof').mockResolvedValue()

      await accountService.registerSafe({
        chainId: CHAINS.SEPOLIA,
        safeAddress: SAFE_ADDR
      })
      await accountService.registerSafe({
        chainId: CHAINS.BASE_SEPOLIA,
        safeAddress: SAFE_ADDR
      })

      const mockSafeTxHash = randomHex({ size: 32 })

      await transactionPersistence.store({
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

      const result = await supertest(app.getHttpServer())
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
        ]
      })
    })
  })
})
