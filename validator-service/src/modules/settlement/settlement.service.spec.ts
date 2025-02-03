import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { EthereumService, generateAccount, randomBigInt, randomHex } from '@safe-global/safenet-nestjs-shared'
import '@safe-global/safenet-nestjs-shared/dist/utils/bigint-to-string'
import { zeroAddress } from 'viem'

import { makeSafenetAttestationEvent, makeSettlementInitiatedEvent } from '../../libs/test/events.utils'
import { TestModules } from '../../libs/test/test.module'
import { AttestationModule } from '../attestation/attestation.module'
import { AttestationService } from '../attestation/attestation.service'
import { DebitStatus } from '../persistence/entity/safenet-transaction-debit.entity'
import { PersistenceService } from '../persistence/persistence.service'
import {
  DebitNotFoundException,
  InvalidAmountError,
  InvalidDebitFeeBeneficiaryError,
  InvalidDebitFeeError,
  SafeAddressMismatchError
} from './settlement.error'
import { SettlementModule } from './settlement.module'
import { SettlementService } from './settlement.service'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'

describe('SettlementService', () => {
  let settlementService: SettlementService
  let attestationService: AttestationService
  let persistenceService: PersistenceService
  let ethereumService: EthereumService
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
  })

  afterEach(async () => {
    await app.close()
  })

  describe('onSettlementInit', () => {
    it('should throw an error if the debit is not found', async () => {
      const settlementHash = randomHex()
      const event = makeSettlementInitiatedEvent({ settlementHash })
      await expect(settlementService.onSettlementInitiated(event)).rejects.toThrow(DebitNotFoundException)
    })

    it('should throw an error if the debit safe is not the same as the spending safe', async () => {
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

      await expect(settlementService.onSettlementInitiated(event)).rejects.toThrow(SafeAddressMismatchError)
    })

    it('should throw an error if the debit amount is greater than the total amount spent', async () => {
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
      await expect(settlementService.onSettlementInitiated(event)).rejects.toThrow(InvalidAmountError)
    })

    it('should throw an error if the fee amount does not match SafenetProtocolGuarantees config', async () => {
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
      await expect(settlementService.onSettlementInitiated(event)).rejects.toThrow(InvalidDebitFeeError)
    })

    it('should throw an error if the fee beneficiary does not match SafenetProtocolGuarantees config', async () => {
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
      await expect(settlementService.onSettlementInitiated(event)).rejects.toThrow(InvalidDebitFeeBeneficiaryError)
    })

    it('should  update a debit status to INITIATED', async () => {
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
})
