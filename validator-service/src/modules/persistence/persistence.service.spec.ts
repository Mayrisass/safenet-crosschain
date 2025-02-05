import { Test, TestingModule } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS, generateAccount, randomHex } from '@safe-global/safenet-nestjs-shared'
import { zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { ChallengeNotFoundException, DebitNotFoundException } from '../settlement/settlement.error'
import { ChallengeStatus } from './entity/safenet-transaction-challenge.entity'
import { DebitStatus } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity, TransactionStatus } from './entity/safenet-transaction.entity'
import { PersistenceModule } from './persistence.module'
import { NewAttestation, NewChallenge, PersistenceService } from './persistence.service'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const TOKEN = 'USDC'
const AMOUNT = 10000000n // 10 USDC
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'

const TRANSACTION_TO_STORE: NewAttestation = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: generateAccount().address,
  status: TransactionStatus.EXECUTED,
  fulfillmentTxHash: randomHex(),
  fulfilledAt: new Date(),
  attestationHash: ATTESTATION_HASH,
  spends: [
    {
      token: TOKEN,
      amount: AMOUNT
    }
  ],
  debits: [
    {
      safe: SAFE_ADDR,
      chainId: CHAINS.SEPOLIA,
      token: TOKEN,
      amount: AMOUNT,
      status: DebitStatus.READY,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 0,
      settlementHash: randomHex()
    }
  ],
  records: []
}

const CHALLENGE_TO_STORE: NewChallenge = {
  settlementHash: randomHex(),
  chainId: CHAINS.BASE_SEPOLIA,
  challengedBy: generateAccount().address,
  challengedTxHash: randomHex(),
  challengedAt: new Date(),
  status: ChallengeStatus.PENDING
}

describe('PersistenceService', () => {
  let persistenceService: PersistenceService
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [TestModules, PersistenceModule, TypeOrmModule.forFeature([SafenetTransactionEntity])],
      controllers: [],
      providers: []
    }).compile()

    persistenceService = app.get<PersistenceService>(PersistenceService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// STORE /////////////////////////////////////
  ///////////////////////////////////////////////////////////////////////

  describe('storeAttestation', () => {
    it('should store a new Safenet transaction', async () => {
      // Store the transaction
      const { id } = await persistenceService.storeAttestation(TRANSACTION_TO_STORE)

      // Retrieve the transaction
      const tx = await persistenceService.getAttestationById(id)
      expect(tx).toBeDefined()
      expect(tx).toMatchObject({
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        ...TRANSACTION_TO_STORE,
        spends: TRANSACTION_TO_STORE.spends?.map((spend) => ({
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          ...spend
        })),
        debits: TRANSACTION_TO_STORE.debits?.map((debit) => ({
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          ...debit
        })),
        records: TRANSACTION_TO_STORE.records?.map((record) => ({
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          ...record
        }))
      })
    })
  })

  describe('storeChallenge', () => {
    it('should store a new challenge', async () => {
      const challenge = await persistenceService.storeChallenge(CHALLENGE_TO_STORE)
      expect(challenge).toBeDefined()
      expect(challenge).toMatchObject(CHALLENGE_TO_STORE)
    })
  })

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// UPDATE ////////////////////////////////////
  ///////////////////////////////////////////////////////////////////////

  describe('updateDebitStatus', () => {
    it('should throw an error if the debit is not found', async () => {
      const settlementChainId = CHAINS.BASE_SEPOLIA
      const nonExistentSettlementHash = randomHex()

      await expect(
        persistenceService.updateDebitStatus(nonExistentSettlementHash, settlementChainId, DebitStatus.INITIATED, {
          txHash: randomHex(),
          at: new Date()
        })
      ).rejects.toThrow(DebitNotFoundException)
    })

    it('should update the debit status to INITIATED ', async () => {
      // Store the transaction
      await persistenceService.storeAttestation(TRANSACTION_TO_STORE)

      // Settlement hash
      const settlementChainId = TRANSACTION_TO_STORE.debits![0].chainId
      const settlementHash = TRANSACTION_TO_STORE.debits![0].settlementHash

      // Update the debit status
      const txHash = randomHex()
      const at = new Date()
      const affected = await persistenceService.updateDebitStatus(
        settlementHash,
        settlementChainId,
        DebitStatus.INITIATED,
        {
          txHash,
          at
        }
      )
      expect(affected).toBe(1)

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toBeDefined()
      expect(debit).toMatchObject({
        ...TRANSACTION_TO_STORE.debits![0],
        updatedAt: expect.any(Date), // Don't know why I need to force this
        status: DebitStatus.INITIATED,
        initTxHash: txHash,
        initAt: at
      })
    })

    it('should update the debit status to CHALLENGED ', async () => {
      // Store the transaction
      await persistenceService.storeAttestation(TRANSACTION_TO_STORE)

      // Settlement hash
      const settlementChainId = TRANSACTION_TO_STORE.debits![0].chainId
      const settlementHash = TRANSACTION_TO_STORE.debits![0].settlementHash

      // Update the debit status
      const txHash = randomHex()
      const at = new Date()
      const affected = await persistenceService.updateDebitStatus(
        settlementHash,
        settlementChainId,
        DebitStatus.CHALLENGED,
        {
          txHash,
          at
        }
      )
      expect(affected).toBe(1)

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toBeDefined()
      expect(debit).toMatchObject({
        ...TRANSACTION_TO_STORE.debits![0],
        updatedAt: expect.any(Date), // Don't know why I need to force this
        status: DebitStatus.CHALLENGED,
        challengedTxHash: txHash,
        challengedAt: at
      })
    })

    it('should update the debit status to EXECUTED ', async () => {
      // Store the transaction
      await persistenceService.storeAttestation(TRANSACTION_TO_STORE)

      // Settlement hash
      const settlementChainId = TRANSACTION_TO_STORE.debits![0].chainId
      const settlementHash = TRANSACTION_TO_STORE.debits![0].settlementHash

      // Update the debit status
      const txHash = randomHex()
      const at = new Date()
      const affected = await persistenceService.updateDebitStatus(
        settlementHash,
        settlementChainId,
        DebitStatus.EXECUTED,
        {
          txHash,
          at
        }
      )
      expect(affected).toBe(1)

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toBeDefined()
      expect(debit).toMatchObject({
        ...TRANSACTION_TO_STORE.debits![0],
        updatedAt: expect.any(Date), // Don't know why I need to force this
        status: DebitStatus.EXECUTED,
        executedTxHash: txHash,
        executedAt: at
      })
    })
  })

  describe('updateChallengeStatus', () => {
    it('should throw an error if the challenge is not found', async () => {
      const nonExistentSettlementHash = randomHex()
      await expect(
        persistenceService.updateChallengeStatus(nonExistentSettlementHash, CHAINS.BASE_SEPOLIA, ChallengeStatus.VALID)
      ).rejects.toThrow(ChallengeNotFoundException)
    })

    it('should update the challenge status', async () => {
      await persistenceService.storeChallenge(CHALLENGE_TO_STORE)

      const affected = await persistenceService.updateChallengeStatus(
        CHALLENGE_TO_STORE.settlementHash,
        CHALLENGE_TO_STORE.chainId,
        ChallengeStatus.VALID
      )
      expect(affected).toBe(1)

      const challenge = await persistenceService.getChallengeBySettlementHash(
        CHALLENGE_TO_STORE.settlementHash,
        CHALLENGE_TO_STORE.chainId
      )
      expect(challenge).toBeDefined()
      expect(challenge).toMatchObject({
        ...CHALLENGE_TO_STORE,
        updatedAt: expect.any(Date),
        status: ChallengeStatus.VALID
      })
    })
  })

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// READ //////////////////////////////////////
  ///////////////////////////////////////////////////////////////////////

  describe('getAttestationById', () => {
    it('should return null if the transaction is not found', async () => {
      const nonExistentId = '3743f506-7680-4725-8cb4-1e854553d7bf'

      const tx = await persistenceService.getAttestationById(nonExistentId)
      expect(tx).toBeNull()
    })

    it('should return a transaction by ID', async () => {
      const { id } = await persistenceService.storeAttestation(TRANSACTION_TO_STORE)

      const tx = await persistenceService.getAttestationById(id)
      expect(tx).toBeDefined()
      expect(tx).toMatchObject(TRANSACTION_TO_STORE)
    })
  })

  describe('getAttestationByAttestationHash', () => {
    it('should return null if the transaction is not found', async () => {
      const nonExistentAttestationHash = randomHex()

      const tx = await persistenceService.getAttestationByAttestationHash(nonExistentAttestationHash)
      expect(tx).toBeNull()
    })

    it('should return a transaction by attestation hash', async () => {
      const { attestationHash } = await persistenceService.storeAttestation(TRANSACTION_TO_STORE)

      const tx = await persistenceService.getAttestationByAttestationHash(attestationHash)
      expect(tx).toBeDefined()
      expect(tx).toMatchObject(TRANSACTION_TO_STORE)
    })
  })

  describe('getDebitBySettlementHash', () => {
    it('should return null if the debit is not found', async () => {
      const chainId = CHAINS.BASE_SEPOLIA
      const nonExistentSettlementHash = randomHex()

      const debit = await persistenceService.getDebitBySettlementHash(nonExistentSettlementHash, chainId)
      expect(debit).toBeNull()
    })

    it('should return a debit by settlement hash', async () => {
      await persistenceService.storeAttestation(TRANSACTION_TO_STORE)
      const chainId = TRANSACTION_TO_STORE.debits![0].chainId
      const settlementHash = TRANSACTION_TO_STORE.debits![0].settlementHash

      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, chainId)
      expect(debit).toBeDefined()
      expect(debit).toMatchObject(TRANSACTION_TO_STORE.debits![0])
    })
  })

  describe('getChallengeBySettlementHash', () => {
    it('should return null if the challenge is not found', async () => {
      const nonExistentSettlementHash = randomHex()
      const challenge = await persistenceService.getChallengeBySettlementHash(
        nonExistentSettlementHash,
        CHAINS.BASE_SEPOLIA
      )
      expect(challenge).toBeNull()
    })

    it('should return a challenge by settlement hash', async () => {
      await persistenceService.storeChallenge(CHALLENGE_TO_STORE)
      const challenge = await persistenceService.getChallengeBySettlementHash(
        CHALLENGE_TO_STORE.settlementHash,
        CHALLENGE_TO_STORE.chainId
      )
      expect(challenge).toBeDefined()
      expect(challenge).toMatchObject(CHALLENGE_TO_STORE)
    })
  })

  describe('getChallengesReadyForFinalization', () => {
    it('should return an empty array if no challenges are ready for finalization', async () => {
      await persistenceService.storeChallenge(CHALLENGE_TO_STORE)

      const challenges = await persistenceService.getChallengesReadyForFinalization(
        CHAINS.BASE_SEPOLIA,
        CHALLENGE_TO_STORE.challengedBy,
        10 // 10 seconds
      )
      expect(challenges.length).toBe(0)
    })

    it('should return the challenges ready for finalization', async () => {
      const challenge = { ...CHALLENGE_TO_STORE, challengedAt: new Date(Date.now() - 2000) }
      await persistenceService.storeChallenge(challenge)

      const challenges = await persistenceService.getChallengesReadyForFinalization(
        CHAINS.BASE_SEPOLIA,
        CHALLENGE_TO_STORE.challengedBy,
        1 // 1 second
      )
      expect(challenges.length).toBe(1)
      expect(challenges[0]).toMatchObject(challenge)
    })
  })
})
