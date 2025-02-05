import { INestApplication, Logger } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  EthereumService,
  generateAccount,
  randomBigInt,
  randomHex,
  RelayerService
} from '@safe-global/safenet-nestjs-shared'
import '@safe-global/safenet-nestjs-shared/dist/utils/bigint-to-string'
import { zeroAddress } from 'viem'

import {
  makeSafenetAttestationEvent,
  makeSettlementChallengedEvent,
  makeSettlementExecutedEvent,
  makeSettlementInitiatedEvent,
  makeSettlementInvalidatedEvent,
  makeSettlementProvenEvent
} from '../../libs/test/events.utils'
import { TestModules } from '../../libs/test/test.module'
import { AttestationEventsListener } from '../attestation/attestation.events-listener'
import { AttestationModule } from '../attestation/attestation.module'
import { ChallengeStatus } from '../persistence/entity/safenet-transaction-challenge.entity'
import { DebitStatus } from '../persistence/entity/safenet-transaction-debit.entity'
import { PersistenceService } from '../persistence/persistence.service'
import {
  DebitNotFoundException,
  InvalidAmountError,
  InvalidDebitFeeBeneficiaryError,
  InvalidDebitFeeError,
  SafeAddressMismatchError,
  InsufficientFundsError
} from './settlement.error'
import { SettlementEventsListener } from './settlement.events-listener'
import { SettlementModule } from './settlement.module'
import { SettlementScheduler } from './settlement.scheduler'
import { SettlementService } from './settlement.service'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'

describe('SettlementEventsListener', () => {
  let settlementService: SettlementService
  let settlementEventsListener: SettlementEventsListener
  let settlementScheduler: SettlementScheduler
  let attestationEventsListener: AttestationEventsListener
  let persistenceService: PersistenceService
  let ethereumService: EthereumService
  let relayerService: RelayerService
  let logger: Logger
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, SettlementModule, AttestationModule],
      controllers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    settlementService = app.get<SettlementService>(SettlementService)
    settlementEventsListener = app.get<SettlementEventsListener>(SettlementEventsListener)
    settlementScheduler = app.get<SettlementScheduler>(SettlementScheduler)
    attestationEventsListener = app.get<AttestationEventsListener>(AttestationEventsListener)
    persistenceService = app.get<PersistenceService>(PersistenceService)
    ethereumService = app.get<EthereumService>(EthereumService)
    relayerService = app.get<RelayerService>(RelayerService)
    logger = new Logger('TestLogger')

    // Spy on logger.log
    jest.spyOn(logger, 'log').mockImplementation()
    ;(settlementService as any).logger = logger
  })

  beforeEach(() => {
    jest.useFakeTimers({ advanceTimers: true })
  })

  afterEach(async () => {
    await app.close()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  describe('onSettlementInit', () => {
    describe('Valid settlement', () => {
      it('should  update a debit status to INITIATED if the settlement is valid', async () => {
        // SafenetProtocolGuarantees contract
        jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH
        })
        await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and update the debit status
        const txHash = randomHex()
        const txTimestamp = randomBigInt()
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash,
          blockTimestamp: txTimestamp,
          transactionHash: txHash
        })
        await settlementEventsListener.onSettlementInitiated(event)

        // Retrieve the debit
        const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
        expect(debit).toMatchObject({
          ...debit,
          status: DebitStatus.INITIATED,
          initAt: new Date(Number(txTimestamp) * 1000),
          initTxHash: txHash
        })
      })
    })

    describe('Invalid settlement', () => {
      it('should throw an InsufficientFundsError if the validator account does not have enough funds to trigger a challenge', async () => {
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(0n) // 0 ETH
        const settlementHash = randomHex()
        const event = makeSettlementInitiatedEvent({ settlementHash })
        await expect(settlementEventsListener.onSettlementInitiated(event)).rejects.toThrow(InsufficientFundsError)
      })

      it('should trigger a challenge if the debit is not found', async () => {
        const challengeTxHash = randomHex()
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

        const settlementHash = randomHex()
        const event = makeSettlementInitiatedEvent({ settlementHash })
        await settlementEventsListener.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(DebitNotFoundException)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: challengeTxHash
        })
      })

      it('should throw an error if the debit safe is not the same as the spending safe', async () => {
        const challengeTxHash = randomHex()

        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH
        })
        safenetAttestationEvent.args.attestation.safe = generateAccount().address
        await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementEventsListener.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(SafeAddressMismatchError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: challengeTxHash
        })
      })

      it('should throw an error if the debit amount is greater than the total amount spent', async () => {
        const challengeTxHash = randomHex()

        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH,
          amountSpend: 10000n,
          amountDebit: 100000n
        })
        await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementEventsListener.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(InvalidAmountError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: challengeTxHash
        })
      })

      it('should throw an error if the fee amount does not match SafenetProtocolGuarantees config', async () => {
        const challengeTxHash = randomHex()

        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

        // SafenetProtocolGuarantees contract
        jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH,
          feeAmount: 1000n
        })
        await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementEventsListener.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(InvalidDebitFeeError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: challengeTxHash
        })
      })

      it('should throw an error if the fee beneficiary does not match SafenetProtocolGuarantees config', async () => {
        const challengeTxHash = randomHex()

        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

        // SafenetProtocolGuarantees contract
        jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH,
          feeBeneficiary: generateAccount().address
        })
        await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementEventsListener.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(InvalidDebitFeeBeneficiaryError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: challengeTxHash
        })
      })
    })
  })

  describe('onSettlementChallenged', () => {
    it('should create a new challenge if the challenge tx is successfully triggered', async () => {
      const challengeTxHash = randomHex()

      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

      const settlementHash = randomHex()
      const settlementChainId = CHAINS.SEPOLIA
      const challenger = generateAccount().address

      // Receive SettlementInitiated Event
      const settlementInitiatedEvent = makeSettlementInitiatedEvent({ settlementHash, chainId: settlementChainId })
      await settlementEventsListener.onSettlementInitiated(settlementInitiatedEvent)

      // Receive SettlementChallenged Event
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: challengeTxHash,
        challenger
      })
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Retrieve the challenge
      const challenge = await persistenceService.getChallengeBySettlementHash(settlementHash, settlementChainId)
      expect(challenge).toBeDefined()
      expect(challenge).toMatchObject({
        ...challenge,
        status: ChallengeStatus.PENDING,
        challengedAt: new Date(Number(settlementChallengedEvent.block.timestamp) * 1000),
        challengedTxHash: challengeTxHash,
        challengedBy: challenger
      })
    })

    it('should update a debit status to CHALLENGED if the challenge tx is successfully triggered', async () => {
      const challengeTxHash = randomHex()

      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)

      const challenger = generateAccount().address

      // Receive SafenetAttestation Event and store transaction
      const safenetAttestationEvent = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        attestationHash: ATTESTATION_HASH
      })
      safenetAttestationEvent.args.attestation.safe = generateAccount().address
      await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

      // Retrieve the transaction
      const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
      const settlementChainId = tx!.debits![0].chainId
      const settlementHash = tx!.debits![0].settlementHash

      // Receive SettlementInitiated Event and throw an error for invalid amount to debit
      const event = makeSettlementInitiatedEvent({
        chainId: settlementChainId,
        settlementHash
      })
      await settlementEventsListener.onSettlementInitiated(event)

      // Receive SettlementChallenged Event
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: challengeTxHash,
        challenger
      })
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Retrieve the challenge
      const challenge = await persistenceService.getChallengeBySettlementHash(settlementHash, settlementChainId)
      expect(challenge).toBeDefined()
      expect(challenge).toMatchObject({
        ...challenge,
        status: ChallengeStatus.PENDING,
        challengedAt: new Date(Number(settlementChallengedEvent.block.timestamp) * 1000),
        challengedTxHash: challengeTxHash,
        challengedBy: challenger
      })

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toMatchObject({
        ...debit,
        status: DebitStatus.CHALLENGED,
        challengedAt: new Date(Number(settlementChallengedEvent.block.timestamp) * 1000),
        challengedTxHash: challengeTxHash
      })
    })
  })

  describe('onSettlementProven & onSettlementExecuted', () => {
    it('should update a debit status to EXECUTED if not challenge has been triggered', async () => {
      jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

      // Receive SafenetAttestation Event and store transaction
      const safenetAttestationEvent = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        attestationHash: ATTESTATION_HASH
      })
      await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)
      const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
      const settlementChainId = tx!.debits![0].chainId
      const settlementHash = tx!.debits![0].settlementHash

      // Receive SettlementInitiated Event and update the debit status
      const initTxHash = randomHex()
      const initTxTimestamp = randomBigInt()
      const settlementInitiatedEvent = makeSettlementInitiatedEvent({
        chainId: settlementChainId,
        blockTimestamp: initTxTimestamp,
        transactionHash: initTxHash,
        settlementHash
      })
      await settlementEventsListener.onSettlementInitiated(settlementInitiatedEvent)

      // Receive SettlementExecuted Event
      const executedTxHash = randomHex()
      const executedTxTimestamp = randomBigInt()
      const settlementExecutedEvent = makeSettlementExecutedEvent({
        chainId: settlementChainId,
        settlementHash,
        transactionHash: executedTxHash,
        blockTimestamp: executedTxTimestamp
      })
      await settlementEventsListener.onSettlementExecuted(settlementExecutedEvent)

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toMatchObject({
        status: DebitStatus.EXECUTED,
        executedAt: new Date(Number(executedTxTimestamp) * 1000),
        executedTxHash: executedTxHash
      })
    })

    it('should update a debit status to EXECUTED if a challenge has been triggered and been proven invalid', async () => {
      const challengeTxHash = randomHex()

      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)
      jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

      // Receive SafenetAttestation Event and store transaction
      const safenetAttestationEvent = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        attestationHash: ATTESTATION_HASH,
        feeBeneficiary: generateAccount().address // invalid fee beneficiary
      })
      await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

      // Retrieve the transaction
      const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
      const settlementChainId = tx!.debits![0].chainId
      const settlementHash = tx!.debits![0].settlementHash

      // Receive SettlementInitiated Event and trigger a challenge for invalid fee beneficiary
      const event = makeSettlementInitiatedEvent({
        chainId: settlementChainId,
        settlementHash
      })
      await settlementEventsListener.onSettlementInitiated(event)

      // Receive SettlementChallenged Event
      const challenger = generateAccount().address
      const challengedTxTimestamp = randomBigInt()
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: challengeTxHash,
        challenger,
        blockTimestamp: challengedTxTimestamp
      })
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Receive SettlementProven Event
      const provenTxHash = randomHex()
      const provenTxTimestamp = randomBigInt()
      const settlementProvenEvent = makeSettlementProvenEvent({
        chainId: settlementChainId,
        settlementHash,
        transactionHash: provenTxHash,
        blockTimestamp: provenTxTimestamp
      })
      await settlementEventsListener.onSettlementProven(settlementProvenEvent)

      // Retrieve the debit
      let debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toMatchObject({
        ...debit,
        status: DebitStatus.PROVEN
      })

      // Retrieve the challenge
      const challenge = await persistenceService.getChallengeBySettlementHash(settlementHash, settlementChainId)
      expect(challenge).toMatchObject({
        ...challenge,
        status: ChallengeStatus.INVALID
      })

      // Receive SettlementExecuted Event
      const executedTxHash = randomHex()
      const executedTxTimestamp = randomBigInt()
      const settlementExecutedEvent = makeSettlementExecutedEvent({
        chainId: settlementChainId,
        settlementHash,
        transactionHash: executedTxHash,
        blockTimestamp: executedTxTimestamp
      })
      await settlementEventsListener.onSettlementExecuted(settlementExecutedEvent)

      // Retrieve the debit
      debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toMatchObject({
        ...debit,
        updatedAt: expect.any(Date),
        status: DebitStatus.EXECUTED,
        executedAt: new Date(Number(executedTxTimestamp) * 1000),
        executedTxHash: executedTxHash
      })
    })
  })
  describe('onSettlementInvalidated', () => {
    it('should update a debit status to INVALID and challenge status as VALID if a challenge has been triggered and not proven correct', async () => {
      const challengeTxHash = randomHex()
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(challengeTxHash)
      jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

      // Receive SafenetAttestation Event and store transaction
      const safenetAttestationEvent = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        attestationHash: ATTESTATION_HASH,
        feeBeneficiary: generateAccount().address // invalid fee beneficiary
      })
      await attestationEventsListener.onSafenetAttestation(safenetAttestationEvent)

      // Retrieve the transaction
      const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)
      const settlementChainId = tx!.debits![0].chainId
      const settlementHash = tx!.debits![0].settlementHash

      // Receive SettlementInitiated Event and trigger a challenge for invalid fee beneficiary
      const event = makeSettlementInitiatedEvent({
        chainId: settlementChainId,
        settlementHash
      })
      await settlementEventsListener.onSettlementInitiated(event)

      // Receive SettlementChallenged Event
      const challenger = generateAccount().address
      const challengedTxTimestamp = randomBigInt()
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: challengeTxHash,
        challenger,
        blockTimestamp: challengedTxTimestamp
      })
      await settlementEventsListener.onSettlementChallenged(settlementChallengedEvent)

      // Advance the timer by 12 minutes (because proof_period is 10min)
      jest.advanceTimersByTime(12 * 60 * 1000)

      // Finalize the challenge
      const finalizeChallengeTxHash = randomHex()
      const finalizeChallengeTxTimestamp = BigInt(Math.floor(Date.now() / 1000))
      const spyOnRelayEthTx = jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(finalizeChallengeTxHash)
      await settlementScheduler.findAndQueueChallengesReadyForFinalization()
      expect(spyOnRelayEthTx).toHaveBeenCalledTimes(1)

      // Receive SettlementInvalidated Event
      const settlementInvalidatedEvent = makeSettlementInvalidatedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: finalizeChallengeTxHash,
        blockTimestamp: finalizeChallengeTxTimestamp
      })
      await settlementEventsListener.onSettlementInvalidated(settlementInvalidatedEvent)

      // Retrieve the challenge
      const challenge = await persistenceService.getChallengeBySettlementHash(settlementHash, settlementChainId)
      expect(challenge).toMatchObject({
        ...challenge,
        status: ChallengeStatus.VALID
      })

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toMatchObject({
        ...debit,
        status: DebitStatus.INVALID
      })
    })
  })
})
