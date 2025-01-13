import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, randomHex } from '@safe-global/safenet-nestjs-shared'
import { Address, Block, Hash, Hex, padHex, zeroAddress } from 'viem'

import { EthereumService, Event } from '../../libs/ethereum/ethereum.service'
import { QueueManager } from '../../libs/queue/queue.manager'
import { QueueManagerTestFactory, waitForJobToComplete } from '../../libs/queue/queue.manager.utils'
import { TestDbModule } from '../../libs/test/test-db.module'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { RelayerService } from '../relayer/relayer.service'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { SettlementModule } from './settlement.module'
import { SettlementScheduler } from './settlement.scheduler'
import { SettlementService } from './settlement.service'
import { SettlementEngineAbi } from './settlement.service'

const token = 'USDC'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const ATTESTATION_TIMESTAMP = new Date(1715000000)
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'
const COLLATERAL = 1000000000000000000n
const SETTLEMENT_INIT_TX_HASH1 = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const SETTLEMENT_INIT_TX_HASH2 = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63452'
const SETTLEMENT_INIT_BLOCK_TIME = new Date(1715000000)

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: PROCESSOR_ADDR,
  fulfillmentTxHash: '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450',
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
      index: 0
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 1
    }
  ],
  records: []
}

const makeSettlementInitEvent = (attestationHash: Hash, chainId: number, debitIndex: number, txHash: Hash) =>
  ({
    chainId,
    eventName: 'SettlementInit',
    address: zeroAddress, // SettlementEngine address,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: BigInt(SETTLEMENT_INIT_BLOCK_TIME.getTime() / 1000) }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(attestationHash as Hex, { size: 32 }), randomHex()],
    transactionHash: txHash,
    transactionIndex: 50,
    args: {
      settlementHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
      settlement: {
        attestationHash,
        attestationTimestamp: BigInt(ATTESTATION_TIMESTAMP.getTime()),
        debitIndex: BigInt(debitIndex),
        debit: {
          chainId: BigInt(chainId),
          safe: SAFE_ADDR,
          token: token,
          amount: 1000n,
          feeBeneficiary: zeroAddress,
          feeAmount: 0n
        }
      }
    }
  }) as Event<typeof SettlementEngineAbi, 'SettlementInit'>

describe('SettlementScheduler', () => {
  let settlementScheduler: SettlementScheduler
  let settlementPersistence: SettlementPersistence
  let settlementService: SettlementService
  let transactionPersistence: TransactionPersistence
  let ethereumService: EthereumService
  let relayerService: RelayerService
  let app: INestApplication
  let addToQueueSpy: jest.SpyInstance

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, SettlementModule]
    })
      .overrideProvider(QueueManager)
      .useFactory(QueueManagerTestFactory)
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    settlementScheduler = app.get(SettlementScheduler)
    settlementService = app.get(SettlementService)
    settlementPersistence = app.get(SettlementPersistence)
    transactionPersistence = app.get(TransactionPersistence)
    ethereumService = app.get(EthereumService)
    relayerService = app.get(RelayerService)

    addToQueueSpy = jest.spyOn(settlementService, 'addToSettlementQueue')
  })

  afterEach(async () => {
    await app.close()
  })

  describe('initPendingSettlements', () => {
    it('should find all READY debits and initiate the settlement', async () => {
      // Insert a transaction
      const tx = await transactionPersistence.store(DTO)

      // Mark the transaction as executed
      await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, ATTESTATION_TIMESTAMP)
      await settlementPersistence.markAsReady(tx.id)

      // Mock getNativeBalance to return enough ETH to cover the collateral
      jest.spyOn(ethereumService, 'getNativeBalance').mockResolvedValue(COLLATERAL)

      // Mock relaySafeTx to return the settlement init tx hash
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_INIT_TX_HASH1)
      jest.spyOn(relayerService, 'relaySafeTx').mockResolvedValueOnce(SETTLEMENT_INIT_TX_HASH2)

      // Manually Trigger the scheduler
      await settlementScheduler.initPendingSettlements()

      // Wait for the jobs to be processed by the worker
      expect(addToQueueSpy).toHaveBeenCalledTimes(2) // 2 debits
      const [job1, job2] = await Promise.all(addToQueueSpy.mock.results.map(({ value }) => value))
      await Promise.all([waitForJobToComplete(job1), waitForJobToComplete(job2)])
      expect(job1.data.debitId).toEqual(tx.debits![0].id)
      expect(job2.data.debitId).toEqual(tx.debits![1].id)

      // Simulate Events
      const event1 = makeSettlementInitEvent(ATTESTATION_HASH, CHAINS.CHIADO, 0, SETTLEMENT_INIT_TX_HASH1)
      await settlementService.onSettlementInit(event1)
      const event2 = makeSettlementInitEvent(ATTESTATION_HASH, CHAINS.OP_SEPOLIA, 1, SETTLEMENT_INIT_TX_HASH2)
      await settlementService.onSettlementInit(event2)

      // Check that the settlement was initiated
      const txAfter = await transactionPersistence.getById(tx.id)
      expect(txAfter.debits![0]).toMatchObject({
        status: 'INITIATED',
        initTxHash: SETTLEMENT_INIT_TX_HASH1
      })
      expect(txAfter.debits![1]).toMatchObject({
        status: 'INITIATED',
        initTxHash: SETTLEMENT_INIT_TX_HASH2,
        initAt: SETTLEMENT_INIT_BLOCK_TIME
      })
    })
  })
})
