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
  makeSettlementInitiatedEvent
} from '../../libs/test/events.utils'
import { TestModules } from '../../libs/test/test.module'
import { AttestationModule } from '../attestation/attestation.module'
import { AttestationService } from '../attestation/attestation.service'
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
import { SettlementModule } from './settlement.module'
import { SettlementService } from './settlement.service'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const TX_HASH = '0x2bf6035b58beeb0e8fc6d56d3652ac5a59be78af85e601ab7a46c96ad1179dc5'

describe('SettlementService', () => {
  let settlementService: SettlementService
  let attestationService: AttestationService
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
    attestationService = app.get<AttestationService>(AttestationService)
    persistenceService = app.get<PersistenceService>(PersistenceService)
    ethereumService = app.get<EthereumService>(EthereumService)
    relayerService = app.get<RelayerService>(RelayerService)
    //logger = app.get<Logger>(Logger)
    logger = new Logger('TestLogger')

    // Spy on logger.log
    jest.spyOn(logger, 'log').mockImplementation()
    ;(settlementService as any).logger = logger
  })

  afterEach(async () => {
    await app.close()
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
        await attestationService.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and update the debit status
        const txHash = randomHex()
        const txTimestamp = randomBigInt()
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          blockTimestamp: txTimestamp,
          transactionHash: txHash,
          settlementHash
        })
        await settlementService.onSettlementInitiated(event)

        // Retrieve the debit
        const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
        expect(debit).toMatchObject({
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
        await expect(settlementService.onSettlementInitiated(event)).rejects.toThrow(InsufficientFundsError)
      })

      it('should trigger a challenge if the debit is not found', async () => {
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

        const settlementHash = randomHex()
        const event = makeSettlementInitiatedEvent({ settlementHash })
        await settlementService.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(DebitNotFoundException)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: TX_HASH
        })
      })

      it('should throw an error if the debit safe is not the same as the spending safe', async () => {
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH
        })
        safenetAttestationEvent.args.attestation.safe = generateAccount().address
        await attestationService.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementService.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(SafeAddressMismatchError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: TX_HASH
        })
      })

      it('should throw an error if the debit amount is greater than the total amount spent', async () => {
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH,
          amountSpend: 10000n,
          amountDebit: 100000n
        })
        await attestationService.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementService.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(InvalidAmountError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: TX_HASH
        })
      })

      it('should throw an error if the fee amount does not match SafenetProtocolGuarantees config', async () => {
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

        // SafenetProtocolGuarantees contract
        jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH,
          feeAmount: 1000n
        })
        await attestationService.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementService.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(InvalidDebitFeeError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: TX_HASH
        })
      })

      it('should throw an error if the fee beneficiary does not match SafenetProtocolGuarantees config', async () => {
        jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
        jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

        // SafenetProtocolGuarantees contract
        jest.spyOn(ethereumService, 'readContract').mockResolvedValue([zeroAddress, 0n, 0n])

        // Receive SafenetAttestation Event and store transaction
        const safenetAttestationEvent = makeSafenetAttestationEvent({
          safe: SAFE_ADDR,
          attestationHash: ATTESTATION_HASH,
          feeBeneficiary: generateAccount().address
        })
        await attestationService.onSafenetAttestation(safenetAttestationEvent)

        // Retrieve the transaction
        const tx = await persistenceService.getByAttestationHash(ATTESTATION_HASH)
        const settlementChainId = tx!.debits![0].chainId
        const settlementHash = tx!.debits![0].settlementHash

        // Receive SettlementInitiated Event and throw an error for invalid amount to debit
        const event = makeSettlementInitiatedEvent({
          chainId: settlementChainId,
          settlementHash
        })
        await settlementService.onSettlementInitiated(event)

        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Invalid debit - triggering challenge',
          error: expect.any(InvalidDebitFeeBeneficiaryError)
        })
        expect(logger.log).toHaveBeenCalledWith({
          msg: 'Challenge triggered',
          settlementHash,
          settlementChainId: event.chainId,
          txHash: TX_HASH
        })
      })
    })
  })

  describe('onSettlementChallenged', () => {
    it('should create a new challenge if the challenge tx is successfully triggered', async () => {
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

      const settlementHash = randomHex()
      const settlementChainId = CHAINS.SEPOLIA
      const challenger = generateAccount().address

      // Receive SettlementInitiated Event
      const settlementInitiatedEvent = makeSettlementInitiatedEvent({ settlementHash, chainId: settlementChainId })
      await settlementService.onSettlementInitiated(settlementInitiatedEvent)

      // Receive SettlementChallenged Event
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: TX_HASH,
        challenger
      })
      await settlementService.onSettlementChallenged(settlementChallengedEvent)

      // Retrieve the challenge
      const challenge = await persistenceService.getChallengeBySettlementHash(settlementHash, settlementChainId)
      expect(challenge).toBeDefined()
      expect(challenge).toMatchObject({
        status: ChallengeStatus.PENDING,
        challengedAt: new Date(Number(settlementChallengedEvent.block.timestamp) * 1000),
        challengedTxHash: TX_HASH,
        challengedBy: challenger
      })
    })

    it('should update a debit status to CHALLENGED if the challenge tx is successfully triggered', async () => {
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(1000000000000000000n) // 1 ETH
      jest.spyOn(relayerService, 'relayEthTx').mockResolvedValue(TX_HASH)

      const challenger = generateAccount().address

      // Receive SafenetAttestation Event and store transaction
      const safenetAttestationEvent = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        attestationHash: ATTESTATION_HASH
      })
      safenetAttestationEvent.args.attestation.safe = generateAccount().address
      await attestationService.onSafenetAttestation(safenetAttestationEvent)

      // Retrieve the transaction
      const tx = await persistenceService.getByAttestationHash(ATTESTATION_HASH)
      const settlementChainId = tx!.debits![0].chainId
      const settlementHash = tx!.debits![0].settlementHash

      // Receive SettlementInitiated Event and throw an error for invalid amount to debit
      const event = makeSettlementInitiatedEvent({
        chainId: settlementChainId,
        settlementHash
      })
      await settlementService.onSettlementInitiated(event)

      // Receive SettlementChallenged Event
      const settlementChallengedEvent = makeSettlementChallengedEvent({
        settlementHash,
        chainId: settlementChainId,
        transactionHash: TX_HASH,
        challenger
      })
      await settlementService.onSettlementChallenged(settlementChallengedEvent)

      // Retrieve the challenge
      const challenge = await persistenceService.getChallengeBySettlementHash(settlementHash, settlementChainId)
      expect(challenge).toBeDefined()

      // Retrieve the debit
      const debit = await persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
      expect(debit).toMatchObject({
        status: DebitStatus.CHALLENGED,
        challengedAt: new Date(Number(settlementChallengedEvent.block.timestamp) * 1000),
        challengedTxHash: TX_HASH
      })
    })
  })
})
