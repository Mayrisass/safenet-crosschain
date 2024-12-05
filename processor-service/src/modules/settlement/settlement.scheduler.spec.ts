import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { getRepositoryToken } from '@nestjs/typeorm'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { randomUUID } from 'crypto'
import { Repository } from 'typeorm'
import { Address, Hex } from 'viem'

import { TestDbModule } from '../../libs/test/test-db.module'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { RelayerService } from '../relayer/relayer.service'
import { SettlementModule } from './settlement.module'
import { SettlementScheduler } from './settlement.scheduler'

const SRC_CHAIN_ID = CHAINS.SEPOLIA
const DEST_CHAIN_ID = CHAINS.BASE_SEPOLIA
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE' as Address
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const EXECUTION_HASH = '0xb4819844003cf7b1f4153e68e2c9708db14f5b78a6ddc52377a65dd4589a4122'

const PENDING_MULTISIG_TX: SafeMultisigTransactionResponse = {
  safe: SAFE_ADDR,
  to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e' as Address,
  value: '0',
  data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
  operation: 0,
  gasToken: '0x0000000000000000000000000000000000000000' as Address,
  safeTxGas: 0,
  baseGas: 0,
  gasPrice: '0',
  refundReceiver: '0x0000000000000000000000000000000000000000' as Address,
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

describe('SettlementScheduler', () => {
  let settlementScheduler: SettlementScheduler
  let relayerService: RelayerService
  let settlementPersistence: SettlementPersistence
  let txRepository: Repository<SafenetTransactionEntity>
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, SettlementModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    relayerService = app.get<RelayerService>(RelayerService)
    settlementScheduler = app.get<SettlementScheduler>(SettlementScheduler)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
    txRepository = app.get<Repository<SafenetTransactionEntity>>(getRepositoryToken(SafenetTransactionEntity))
  })

  afterEach(async () => {
    await app.close()
  })

  describe('settleProcessingSafenetSettlements', () => {
    it('should find one processing safenet transaction and settle it', async () => {
      jest.spyOn(relayerService, 'relay').mockResolvedValueOnce(EXECUTION_HASH)

      const transaction: SafenetTransactionEntity = {
        id: randomUUID(),
        safe: SAFE_ADDR,
        chainId: DEST_CHAIN_ID,
        safeTxHash: SAFE_TX_HASH,
        to: PENDING_MULTISIG_TX.to as Address,
        value: BigInt(PENDING_MULTISIG_TX.value),
        data: PENDING_MULTISIG_TX.data as Hex,
        operation: PENDING_MULTISIG_TX.operation.toString(),
        safeTxGas: BigInt(PENDING_MULTISIG_TX.safeTxGas),
        baseGas: BigInt(PENDING_MULTISIG_TX.baseGas),
        gasPrice: BigInt(PENDING_MULTISIG_TX.gasPrice),
        gasToken: PENDING_MULTISIG_TX.gasToken as Address,
        refundReceiver: PENDING_MULTISIG_TX.refundReceiver as Address,
        signatures: '0x112233',
        fundsReqToken: 'USDC',
        fundsReqAmount: 10000n,
        processor: '0xe126b356879d351A97FC6fb93fcb49A7F0e43675',
        executionHash: EXECUTION_HASH,
        fundsSettlements: [],
        createdAt: new Date(),
        updatedAt: new Date()
      }

      // Making typescript happy, it wants the whole transaction instance for settlements
      const settlementId = randomUUID()
      transaction.fundsSettlements = [
        {
          id: settlementId,
          chainId: SRC_CHAIN_ID,
          createdAt: new Date(),
          updatedAt: new Date(),
          transaction: transaction,
          token: 'USDC',
          amount: 10000n,
          status: 'PROCESSING'
        }
      ]

      await txRepository.save(transaction)

      await settlementScheduler.settleProcessingSafenetSettlements()

      const settlement = await settlementPersistence.getById(settlementId)

      expect(settlement).toEqual({
        id: settlementId,
        chainId: SRC_CHAIN_ID,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        token: 'USDC',
        amount: 10000n,
        settlementHash: EXECUTION_HASH,
        status: 'SETTLED'
      })
    })
  })
})
