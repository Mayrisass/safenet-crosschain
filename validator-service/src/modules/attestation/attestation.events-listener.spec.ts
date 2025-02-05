import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { hashSettlement } from '@safe-global/safenet-nestjs-shared'
import { zeroAddress } from 'viem'

import { makeSafenetAttestationEvent } from '../../libs/test/events.utils'
import { TestModules } from '../../libs/test/test.module'
import { DebitStatus } from '../persistence/entity/safenet-transaction-debit.entity'
import { TransactionStatus } from '../persistence/entity/safenet-transaction.entity'
import { PersistenceService } from '../persistence/persistence.service'
import { TokenNotFoundException } from './attestation.error'
import { AttestationEventsListener } from './attestation.events-listener'
import { AttestationModule } from './attestation.module'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'

describe('AttestationEventsListener', () => {
  let attestationEventsListener: AttestationEventsListener
  let persistenceService: PersistenceService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, AttestationModule],
      controllers: []
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    attestationEventsListener = app.get<AttestationEventsListener>(AttestationEventsListener)
    persistenceService = app.get<PersistenceService>(PersistenceService)
  })

  afterEach(async () => {
    await app.close()
  })

  describe('onSafenetAttestation', () => {
    it('should throw an error TokenNotFoundException if the token is not found in the config', async () => {
      const event = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        token: '0x0000000000000000000000000000000000000000'
      })
      await expect(attestationEventsListener.onSafenetAttestation(event)).rejects.toThrow(TokenNotFoundException)
    })

    it('should store the transaction in the DB', async () => {
      const event = makeSafenetAttestationEvent({
        safe: SAFE_ADDR,
        attestationHash: ATTESTATION_HASH
      })
      await attestationEventsListener.onSafenetAttestation(event)

      const tx = await persistenceService.getAttestationByAttestationHash(ATTESTATION_HASH)

      expect(tx).toMatchObject({
        safe: event.args.attestation.safe,
        chainId: event.chainId,
        status: TransactionStatus.EXECUTED,
        liquidityProvider: event.args.attestation.liquidityProvider,
        fulfillmentTxHash: event.transactionHash,
        fulfilledAt: new Date(Number(event.args.attestation.timestamp) * 1000),
        attestationHash: event.args.attestationHash,
        spends: event.args.attestation.spends.map((spend) => ({
          token: 'USDC',
          amount: spend.amount
        })),
        debits: event.args.attestation.debits.map((debit, index) => ({
          chainId: Number(debit.chainId),
          token: 'USDC',
          amount: debit.amount,
          safe: debit.safe,
          feeBeneficiary: debit.feeBeneficiary,
          feeAmount: debit.feeAmount,
          status: DebitStatus.READY,
          settlementHash: hashSettlement({
            chainId: Number(debit.chainId),
            settlementEngineAddress: zeroAddress,
            settlement: {
              attestationHash: event.args.attestationHash,
              attestationTimestamp: event.args.attestation.timestamp,
              debitIndex: BigInt(index),
              debit: {
                safe: debit.safe,
                chainId: Number(debit.chainId),
                token: debit.token,
                amount: debit.amount,
                feeBeneficiary: debit.feeBeneficiary,
                feeAmount: debit.feeAmount,
                index
              },
              liquidityProvider: event.args.attestation.liquidityProvider
            }
          })
        })),
        records: event.args.attestation.records.map((r) => ({
          recorder: r.recorder,
          kind: r.kind,
          data: r.data
        }))
      })
    })
  })
})
