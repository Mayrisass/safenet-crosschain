import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, generateAccount, randomHex } from '@safe-global/safenet-nestjs-shared'
import { Address, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { ChallengePersistence } from './challenge.persistence'
import { ChallengeStatus } from './entity/safenet-transaction-challenge.entity'
import { PersistenceModule } from './persistence.module'
import { SettlementPersistence } from './settlement.persistence'
import { TransactionPersistence } from './transaction.persistence'

const token = 'USDC'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: PROCESSOR_ADDR,
  safeTx: {
    safe: SAFE_ADDR,
    chainId: CHAINS.BASE_SEPOLIA,
    safeTxHash: SAFE_TX_HASH,
    to: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
    value: 0n,
    data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
    operation: '0',
    safeTxGas: 0n,
    baseGas: 0n,
    gasPrice: 0n,
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    signatures:
      '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f'
  },
  spends: [
    {
      token,
      amount: 10000n
    }
  ],
  debits: [
    {
      chainId: CHAINS.CHIADO,
      amount: 4950n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 0,
      safe: SAFE_ADDR
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 1,
      safe: SAFE_ADDR
    }
  ],
  records: []
}

describe('ChallengePersistence', () => {
  let transactionPersistence: TransactionPersistence
  let settlementPersistence: SettlementPersistence
  let challengePersistence: ChallengePersistence
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, PersistenceModule]
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
    challengePersistence = app.get<ChallengePersistence>(ChallengePersistence)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  const prepare = async () => {
    const challengedBy = generateAccount().address
    const challengedTxHash = randomHex()
    const challengedAt = new Date()
    const settlementHash = randomHex()
    const attestationHash = randomHex()

    // Load transaction in the database
    const tx = await transactionPersistence.store(DTO)

    const debitId = tx.debits![0].id

    // Store settlement hash
    await settlementPersistence.addSettlementHash(debitId, settlementHash)

    // Store attestation hash
    await transactionPersistence.markAsExecuted(tx.id, attestationHash, new Date())

    const debit = await settlementPersistence.getById(debitId)

    return { debit, challengedBy, challengedTxHash, challengedAt, settlementHash, attestationHash }
  }

  describe('create', () => {
    it('should create a new challenge', async () => {
      const { debit, challengedBy, challengedTxHash, challengedAt, settlementHash } = await prepare()

      const challenge = {
        debit,
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt
      }
      // Create the challenge
      const createdChallenge = await challengePersistence.create(challenge)

      // Check that the challenge was created
      expect(createdChallenge).toBeDefined()
      expect(createdChallenge).toMatchObject({
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        debit: debit,
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash: settlementHash!,
        challengedBy,
        challengedTxHash,
        challengedAt
      })
    })
  })

  describe('updateStatus', () => {
    it('should update the status of a challenge', async () => {
      const { debit, challengedBy, challengedTxHash, challengedAt, settlementHash } = await prepare()

      const challenge = {
        debit,
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt
      }
      // Create the challenge
      const createdChallenge = await challengePersistence.create(challenge)

      // Update the status of the challenge
      const affected = await challengePersistence.updateStatus(createdChallenge.id, ChallengeStatus.WAITING)

      // Check that the challenge was updated
      expect(affected).toBe(1)
      expect(await challengePersistence.getBySettlementHash(debit.chainId, settlementHash)).toMatchObject({
        chainId: debit.chainId,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt,
        status: ChallengeStatus.WAITING
      })
    })
  })

  describe('getBySettlementHash', () => {
    it('should return null if the challenge does not exist', async () => {
      const settlementHash = randomHex()
      const challenge = await challengePersistence.getBySettlementHash(CHAINS.CHIADO, settlementHash)
      expect(challenge).toBeNull()
    })

    it('should get a challenge by its settlement hash', async () => {
      const { debit, challengedBy, challengedTxHash, challengedAt, settlementHash } = await prepare()
      const challenge = {
        debit,
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt
      }
      // Create the challenge
      await challengePersistence.create(challenge)

      // Get the challenge by its settlement hash
      const foundChallenge = await challengePersistence.getBySettlementHash(debit.chainId, settlementHash)
      expect(foundChallenge).toMatchObject({
        chainId: debit.chainId,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt,
        status: ChallengeStatus.PENDING
      })
    })
  })

  describe('getByAttestationHash', () => {
    it('should return an empty array if the challenge does not exist', async () => {
      const attestationHash = randomHex()
      const challenges = await challengePersistence.getByAttestationHash(attestationHash)
      expect(challenges).toEqual([])
    })

    it('should get all challenges by their attestation hash', async () => {
      const { debit, challengedBy, challengedTxHash, challengedAt, settlementHash, attestationHash } = await prepare()
      const challenge = {
        debit,
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt
      }
      // Create the challenge
      await challengePersistence.create(challenge)

      // Get all challenges by their attestation hash
      const challenges = await challengePersistence.getByAttestationHash(attestationHash)
      expect(challenges.length).toBe(1)
      expect(challenges[0]).toMatchObject({
        chainId: debit.chainId,
        status: ChallengeStatus.PENDING,
        settlementHash,
        challengedBy,
        challengedTxHash,
        challengedAt
      })
    })
  })
})
