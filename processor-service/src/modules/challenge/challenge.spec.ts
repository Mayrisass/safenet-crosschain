import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Test } from '@nestjs/testing'
import {
  CHAINS,
  EntryPointAbi,
  EthereumService,
  GlobalExceptionFilter,
  MessageSenderAbi,
  randomHex,
  RelayerService
} from '@safe-global/safenet-nestjs-shared'
import { encodeFunctionData } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { ChallengePersistence } from '../persistence/challenge.persistence'
import { ChallengeStatus } from '../persistence/entity/safenet-transaction-challenge.entity'
import { ChallengeNotFoundException, TransactionNotFoundException } from '../persistence/persistence.error'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { ChallengeEventsListener } from './challenge.events-listener'
import { ChallengeModule } from './challenge.module'
import { ChallengeService } from './challenge.service'
import { makeSafenetAttestationRecorded, makeExecTransactionDTO } from './challenge.test.utils'

describe('ChallengeService', () => {
  let challengeService: ChallengeService
  let challengeEventsListener: ChallengeEventsListener
  let challengePersistence: ChallengePersistence
  let ethereumService: EthereumService
  let relayerService: RelayerService
  let configService: ConfigService
  let transactionPersistence: TransactionPersistence
  let settlementPersistence: SettlementPersistence
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, ChallengeModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    app.useGlobalFilters(new GlobalExceptionFilter())
    await app.init()

    challengeService = app.get<ChallengeService>(ChallengeService)
    challengeEventsListener = app.get<ChallengeEventsListener>(ChallengeEventsListener)
    challengePersistence = app.get<ChallengePersistence>(ChallengePersistence)
    ethereumService = app.get<EthereumService>(EthereumService)
    relayerService = app.get<RelayerService>(RelayerService)
    configService = app.get<ConfigService>(ConfigService)
    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
    settlementPersistence = app.get<SettlementPersistence>(SettlementPersistence)
  })

  afterEach(async () => {
    await app.close()
  })

  describe('bridgeAttestation', () => {
    it('should successfully bridge an attestation', async () => {
      const MESSAGE_FEE = 10000000000000000n // 0.01 ETH
      const spyOnReadContract = jest.spyOn(ethereumService, 'readContract').mockResolvedValue(MESSAGE_FEE)
      const TX_HASH = randomHex()
      const spyOnRelaySafeTx = jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValue(TX_HASH)

      // Inputs
      const attestationHash = randomHex()
      const chainId = CHAINS.BASE_SEPOLIA

      const txHash = await challengeService.bridgeAttestation({ chainId, attestationHash })

      // Assertions
      expect(spyOnReadContract).toHaveBeenCalledWith({
        chainId: CHAINS.BASE_SEPOLIA,
        address: configService.get('message_sender.11155111.address'),
        abi: MessageSenderAbi,
        method: 'getMessageFee',
        args: [BigInt(CHAINS.SEPOLIA), configService.get('message_receiver.11155111.address'), expect.any(String)]
      })

      expect(spyOnRelaySafeTx).toHaveBeenCalledWith({
        chainId: CHAINS.BASE_SEPOLIA,
        safeAddress: configService.get('processors.safes.11155111'),
        transactions: [
          {
            to: configService.get('entrypoints.11155111.address'),
            value: MESSAGE_FEE.toString(),
            data: encodeFunctionData({
              abi: EntryPointAbi,
              functionName: 'sendAttestation',
              args: [attestationHash]
            })
          }
        ],
        signerKey: configService.get('processors.signing_key')
      })

      expect(txHash).toBe(TX_HASH)
    })
  })

  describe('onSafenetAttestationRecorded', () => {
    it('should throw TransactionNotFoundException if the transaction does not exist', async () => {
      const ATTESTATION_HASH = randomHex()

      // Assert that the transaction does not exist
      await expect(
        challengeEventsListener.onSafenetAttestationRecorded(
          makeSafenetAttestationRecorded({ chainId: CHAINS.BASE_SEPOLIA, attestationHash: ATTESTATION_HASH })
        )
      ).rejects.toThrow(TransactionNotFoundException)
    })

    it('should throw ChallengeNotFoundException if the challenge does not exist', async () => {
      // Prepare a transaction and associated settlements
      const tx = await transactionPersistence.store(
        makeExecTransactionDTO({
          chainId: CHAINS.BASE_SEPOLIA
        })
      )
      const ATTESTATION_HASH = randomHex()
      const SETTLEMENT_HASH = randomHex()
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, new Date())

      const debit = tx.debits![0]
      await settlementPersistence.addSettlementHash(debit.id, SETTLEMENT_HASH)

      // Trigger the event onSafenetAttestationRecorded
      // Assert that the challenge does not exist
      await expect(
        challengeEventsListener.onSafenetAttestationRecorded(
          makeSafenetAttestationRecorded({ chainId: CHAINS.BASE_SEPOLIA, attestationHash: ATTESTATION_HASH })
        )
      ).rejects.toThrow(ChallengeNotFoundException)
    })

    it('should successfully handle an attestation recorded', async () => {
      // Prepare a transaction and associated settlement and challenges
      const tx = await transactionPersistence.store(
        makeExecTransactionDTO({
          chainId: CHAINS.BASE_SEPOLIA
        })
      )
      const ATTESTATION_HASH = randomHex()
      const SETTLEMENT_HASH = randomHex()
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, new Date())

      const debit = tx.debits![0]
      await settlementPersistence.addSettlementHash(debit.id, SETTLEMENT_HASH)

      await challengeService.storeChallenge({
        chainId: CHAINS.BASE_SEPOLIA,
        settlementHash: SETTLEMENT_HASH,
        challengedBy: tx.safe,
        challengedAt: new Date(),
        challengedTxHash: randomHex(),
        status: ChallengeStatus.PENDING,
        debit: tx.debits![0]
      })

      // Trigger the event onSafenetAttestationRecorded
      await challengeEventsListener.onSafenetAttestationRecorded(
        makeSafenetAttestationRecorded({ chainId: CHAINS.BASE_SEPOLIA, attestationHash: ATTESTATION_HASH })
      )

      // Assert that the challenge has been updated to waiting
      const challenges = await challengePersistence.getByAttestationHash(ATTESTATION_HASH)
      expect(challenges).toHaveLength(1)
      expect(challenges[0]).toMatchObject({
        status: ChallengeStatus.WAITING,
        settlementHash: SETTLEMENT_HASH
      })
    })
  })
})
