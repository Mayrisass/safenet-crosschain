import { Test } from '@nestjs/testing'
import { CHAIN_ID_BASE_SEPOLIA, CHAIN_ID_SEPOLIA, generateAccount } from '../../libs/test/test.utils'
import { SafenetController } from './safenet.controller'
import { SafenetService } from './safenet.service'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { TypeOrmModule } from '@nestjs/typeorm'
import { PersistenceModule } from '../persistence/persistence.module'
import { SafeNotDeployedError } from '../../libs/safe/safe.error'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { SafenetScheduler } from './safenet.scheduler'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { Hex } from 'viem'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { EthereumService } from '../../libs/ethereum/ethereum.service'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { Address } from 'viem'
import { signMessage } from 'viem/accounts'
import { RecipientSignatureRequestEntity } from './guarantee/recipientsignature/recipientsignature.request.entity'
import { SimulationResultStatus } from './dto/simulation.dto'
import { TestDbModule } from '../../libs/test/test-db.module'
import supertest from 'supertest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { NoGuardError } from './safenet.error'
import { SafeAlreadyExistException, SafeNotFoundException } from '../persistence/persistence.error'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const GUARD_ADDR = '0x865544E0599589BA604b0449858695937d571382'

const SAFE = {
  chainId: CHAIN_ID_SEPOLIA,
  address: SAFE_ADDR,
  owners: ['0x0000000000000000000000000000000000000001'],
  threshold: 1,
  nonce: 0,
  version: '1.3.0',
  guard: GUARD_ADDR
}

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

describe('SafenetController', () => {
  let safeTransactionService: SafeTransactionService
  let settlementPersistence: SettlementPersistence
  let ethereumERC20Service: EthereumERC20Service
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [
        TestDbModule,
        TypeOrmModule.forFeature([RecipientSignatureRequestEntity]),
        PersistenceModule // TODO: Should be mocked in theory...
      ],
      controllers: [SafenetController],
      providers: [
        SafenetService,
        SafenetScheduler,
        SafenetMultisigTxParser,
        NoContractRecipientGuaranteeCheck,
        NoDelegateCallGuaranteeCheck,
        RecipientSignatureGuaranteeCheck,
        // Stub services
        {
          provide: EthereumService,
          useValue: {}
        },
        {
          provide: EthereumERC20Service,
          useValue: {
            getToken: ({ token }) => ({
              address: token,
              name: 'USDC',
              symbol: 'USDC',
              decimals: 6
            }),
            getBalance: jest.fn().mockResolvedValue(1000000000n) // 1000.000000 USDC
          }
        },
        {
          provide: SafeService,
          useValue: {}
        },
        {
          provide: SafeTransactionService,
          useValue: {
            loadSafe: () => SAFE
          }
        }
      ]
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    safeTransactionService = app.get(SafeTransactionService)
    settlementPersistence = app.get(SettlementPersistence)
    ethereumERC20Service = app.get(EthereumERC20Service)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('GET /account/:chainId/:safe', () => {
    it('should fail if the Safe is not found', async () => {
      const randomAccount = generateAccount()
      const expectedError = new SafeNotFoundException(randomAccount.address)

      await supertest(app.getHttpServer()).get(`/account/${CHAIN_ID_SEPOLIA}/${randomAccount.address}`).expect({
        statusCode: expectedError.getStatus(),
        message: expectedError.message
      })
    })

    it('should fail if chainId is not supported', async () => {
      const unsupportedChainId = 0

      await supertest(app.getHttpServer()).get(`/account/${unsupportedChainId}/${SAFE_ADDR}`).expect({
        statusCode: HttpStatus.BAD_REQUEST,
        message: 'Validation failed: : Invalid Chain ID'
      })
    })

    it('should return the Safenet-enabled Safe', async () => {
      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR
        })
        .expect(HttpStatus.CREATED)

      await supertest(app.getHttpServer())
        .get(`/account/${CHAIN_ID_SEPOLIA}/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          guard: GUARD_ADDR,
          guarantees: []
        })
    })
  })

  describe('POST /account', () => {
    it('should fail if the Safe does not exist or is not deployed', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockRejectedValueOnce(new SafeNotDeployedError(1, SAFE_ADDR))

      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR
        })
        .expect(HttpStatus.BAD_REQUEST)
    })

    it('should fail if Safenet is not enabled on the Safe (no guard) ', async () => {
      jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue({
        ...SAFE,
        guard: '0x0000000000000000000000000000000000000000'
      })

      const expectedError = new NoGuardError(SAFE_ADDR, GUARD_ADDR, CHAIN_ID_SEPOLIA)

      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR
        })
        .expect({
          statusCode: expectedError.getStatus(),
          message: expectedError.message
        })
    })

    it('should fail if the Safe is already registered', async () => {
      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR
        })
        .expect(HttpStatus.CREATED)

      const expectedError = new SafeAlreadyExistException(SAFE_ADDR)

      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR
        })
        .expect({
          statusCode: expectedError.getStatus(),
          message: expectedError.message
        })
    })

    it('should register sucessfully a Safenet-enabled Safe', async () => {
      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR
        })
        .expect(HttpStatus.CREATED)

      await supertest(app.getHttpServer())
        .get(`/account/${CHAIN_ID_SEPOLIA}/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          guard: GUARD_ADDR,
          guarantees: []
        })
    })

    it('should register sucessfully a Safenet-enabled Safe with some guarantees', async () => {
      const guarantees = ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']

      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          guarantees
        })
        .expect(HttpStatus.CREATED)

      await supertest(app.getHttpServer())
        .get(`/account/${CHAIN_ID_SEPOLIA}/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          guard: GUARD_ADDR,
          guarantees
        })
    })
  })

  describe('GET /balances/:safe', () => {
    beforeEach(async () => {
      await supertest(app.getHttpServer()).post(`/account`).send({
        chainId: CHAIN_ID_SEPOLIA,
        safe: SAFE_ADDR,
        guarantees: []
      })

      await supertest(app.getHttpServer()).post(`/account`).send({
        chainId: CHAIN_ID_BASE_SEPOLIA,
        safe: SAFE_ADDR,
        guarantees: []
      })
    })

    it('should return a Safenet Balance', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance), USDC
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance), USDC
        .mockResolvedValueOnce(0n) // third call (source chain balance), DAI
        .mockResolvedValueOnce(73n) // fourth call (destination chain balance), DAI

      await supertest(app.getHttpServer())
        .get(`/balances/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          USDC: (1000000000n + 1000000n).toString(),
          DAI: 73n.toString()
        })
    })

    it('should return a Safenet Balance including processing safenet txs amount', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance), USDC
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance), USDC
        .mockResolvedValueOnce(0n) // third call (source chain balance), DAI
        .mockResolvedValueOnce(73n) // fourth call (destination chain balance), DAI
      jest.spyOn(settlementPersistence, 'getProcessingBySafeAndToken').mockResolvedValueOnce([
        {
          chainId: 11155111,
          amount: 1000n,
          token: 'USDC',
          status: 'PROCESSING',
          settlementHash: undefined,
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          transaction: expect.anything()
        }
      ])

      await supertest(app.getHttpServer())
        .get(`/balances/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          USDC: (1000000000n + 1000000n - 1000n).toString(),
          DAI: 73n.toString()
        })
    })
  })

  describe('POST /tx/simulate/:chainId', () => {
    beforeEach(() => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // balance on Sepolia
        .mockResolvedValueOnce(0n) // balance on Base Sepolia
    })

    it('should return an empty safenet tx simulation result if no guarantees are enabled', async () => {
      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_SEPOLIA,
          safe: SAFE_ADDR,
          guarantees: []
        })
        .expect(HttpStatus.CREATED)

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
      await supertest(app.getHttpServer())
        .post(`/account`)
        .send({
          chainId: CHAIN_ID_BASE_SEPOLIA,
          safe: SAFE_ADDR,
          guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
        })
        .expect(HttpStatus.CREATED)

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
