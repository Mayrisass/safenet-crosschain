import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { CHAINS, generateAccount } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'
import { Hex } from 'viem'
import { Address } from 'viem'
import { signMessage } from 'viem/accounts'

import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { QueueManager } from '../../libs/queue/queue.manager'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { TestDbModule } from '../../libs/test/test-db.module'
import { AccountService } from '../account/account.service'
import { BalanceService } from '../balance/balance.service'
import { SimulationResultStatus } from './dto/simulation.dto'
import { TransactionModule } from './transaction.module'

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

  beforeEach(async () => {
    // Why we're mocking the EthereumEventListenerService:
    // The JSON-RPC Service imports the SafenetService which in turn imports the EthereumEventListenerService
    // Because we're mocking many dependencies, the EthereumEventListenerService fails to properly clean up because somewhere in the tree something is mocked..
    // There are two solutions to this:
    // 1. Figure out which mock is causing the issue and fix that one
    // 2. Mock the EthereumEventListenerService
    // Since the EthereumEventListenerService is irrelevant to this test suite, we just mock it
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, TestDbModule, TransactionModule]
    })
      .overrideProvider(EthereumEventListenerService) // EthereumEventListenerService has to be mocked to prevent memory leaks
      .useValue(createMock<EthereumEventListenerService>())
      .overrideProvider(QueueManager) // QueueManager has to be mocked to prevent memory leaks
      .useValue(createMock<QueueManager>())
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    ethereumERC20Service = app.get(EthereumERC20Service)
    ethereumService = app.get(EthereumService)
    accountService = app.get<AccountService>(AccountService)
    balanceService = app.get<BalanceService>(BalanceService)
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
      jest
        .spyOn(accountService, 'getSafe')
        .mockResolvedValue({ chainId: CHAIN_ID_SEPOLIA, safe: SAFE_ADDR, guard: GUARD_ADDR, guarantees: [] })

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
      jest.spyOn(accountService, 'getSafe').mockResolvedValue({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guard: GUARD_ADDR,
        guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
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
})
