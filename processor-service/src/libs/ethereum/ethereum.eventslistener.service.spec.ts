import { createMock, DeepMocked } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS, DomainException } from '@safe-global/safenet-nestjs-shared'
import { CronJob } from 'cron'
import { Block, erc20Abi, parseAbiItem } from 'viem'

import { TestDbModule } from '../test/test-db.module'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { EthereumEventListenerService } from './ethereum.eventslistener.service'
import { EthereumService, Event } from './ethereum.service'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const JOB_NAME = 'erc20-transfer'
const EVENT_DEFINITION = {
  abi: erc20Abi,
  event: parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)')
}
const START_BLOCK = 100n
const CURRENT_BLOCK = 200n
const CURRENT_BLOCK_TIME = 1710000000n
const BLOCK_CONFIRMATIONS = 10n

const makeTransferEvent = (blockNumber: bigint, blockTime: bigint) =>
  ({
    chainId: CHAIN_ID_SEPOLIA,
    eventName: 'Transfer',
    args: {
      from: '0x0000000000000000000000000000000000000001',
      to: '0x0000000000000000000000000000000000000002',
      value: 1000000000000000000n
    },
    address: '0x0000000000000000000000000000000000000003',
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
    blockNumber,
    block: createMock<Block>({ timestamp: blockTime }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [
      '0x0000000000000000000000000000000000000000000000000000000000000001',
      '0x0000000000000000000000000000000000000000000000000000000000000002',
      '0x0000000000000000000000000000000000000000000000000DE0B6B3A7640000'
    ],
    transactionHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
    transactionIndex: 50
  }) as Event<typeof erc20Abi, 'Transfer'>

describe('EthereumEventListenerService', () => {
  let app: INestApplication
  let service: EthereumEventListenerService
  let ethereumService: DeepMocked<EthereumService>

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, TypeOrmModule.forFeature([EventsListenerEntity])],
      providers: [EthereumEventListenerService]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    service = app.get<EthereumEventListenerService>(EthereumEventListenerService)
    ethereumService = app.get(EthereumService)
  })

  afterEach(async () => {
    await app.close()
  })

  describe('registerEventListener', () => {
    it('should register an event listener in the SchedulerRegistry and record the last processed block', async () => {
      const registrySetSpy = jest.spyOn(service['registry'], 'set')

      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: jest.fn(),
        eventDefinition: EVENT_DEFINITION,
        options: {
          startBlock: START_BLOCK,
          cron: '0 0 0 1 1 *',
          maxBlocksToProcess: 1000n,
          blockConfirmations: BLOCK_CONFIRMATIONS
        }
      })

      expect(registrySetSpy).toHaveBeenCalledWith(`${JOB_NAME}-${CHAIN_ID_SEPOLIA}`, expect.any(CronJob))
    })
  })

  describe('runJob', () => {
    it('should throw an unexpected exception and stop processing events', async () => {
      const event = makeTransferEvent(CURRENT_BLOCK, CURRENT_BLOCK_TIME)
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(CURRENT_BLOCK)
      jest.spyOn(ethereumService, 'getBlock').mockRejectedValue(new Error('Unexpected error'))
      jest.spyOn(ethereumService, 'getLogs').mockResolvedValue([event])

      const eventCallback = jest.fn().mockResolvedValueOnce(true)
      const options = {
        startBlock: START_BLOCK,
        cron: '0 0 0 1 1 *',
        maxBlocksToProcess: 1000n,
        blockConfirmations: BLOCK_CONFIRMATIONS
      }

      // Register event listener
      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      // Run job
      await expect(
        service.runJob({
          jobName: JOB_NAME,
          chainId: CHAIN_ID_SEPOLIA,
          onEventCallback: eventCallback,
          eventDefinition: EVENT_DEFINITION,
          options
        })
      ).rejects.toThrow('Unexpected error')
    })

    it('should throw a domain exception and continue processing events', async () => {
      const event = makeTransferEvent(CURRENT_BLOCK, CURRENT_BLOCK_TIME)
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(CURRENT_BLOCK)
      jest.spyOn(ethereumService, 'getBlock').mockResolvedValue(event.block)
      jest.spyOn(ethereumService, 'getLogs').mockResolvedValue([event])

      const eventCallback = jest.fn().mockRejectedValue(new DomainException('Business exception'))
      const options = {
        startBlock: START_BLOCK,
        cron: '0 0 0 1 1 *',
        maxBlocksToProcess: 1000n,
        blockConfirmations: BLOCK_CONFIRMATIONS
      }

      // Register event listener
      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      // Run job
      await service.runJob({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      expect(eventCallback).toHaveBeenCalledTimes(1)
      expect(eventCallback).toHaveBeenCalledWith(event)

      expect(await service.getEventsListeners()).toEqual([
        {
          jobName: JOB_NAME,
          chainId: CHAIN_ID_SEPOLIA,
          lastProcessedBlock: CURRENT_BLOCK - BLOCK_CONFIRMATIONS,
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date)
        }
      ])
    })

    it('should execute job logic', async () => {
      const event = makeTransferEvent(CURRENT_BLOCK, CURRENT_BLOCK_TIME)
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(CURRENT_BLOCK)
      jest.spyOn(ethereumService, 'getBlock').mockResolvedValue(event.block)
      jest.spyOn(ethereumService, 'getLogs').mockResolvedValue([event])

      const eventCallback = jest.fn().mockResolvedValueOnce(true)
      const options = {
        startBlock: START_BLOCK,
        cron: '0 0 0 1 1 *',
        maxBlocksToProcess: 1000n,
        blockConfirmations: BLOCK_CONFIRMATIONS
      }

      // Register event listener
      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      // Run job
      await service.runJob({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      expect(eventCallback).toHaveBeenCalledTimes(1)
      expect(eventCallback).toHaveBeenCalledWith(event)

      expect(await service.getEventsListeners()).toEqual([
        {
          jobName: JOB_NAME,
          chainId: CHAIN_ID_SEPOLIA,
          lastProcessedBlock: CURRENT_BLOCK - BLOCK_CONFIRMATIONS,
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date)
        }
      ])
    })

    it('should use startBlock if higher than lastProcessedBlock', async () => {
      const NEW_START_BLOCK = 9000n
      const event = makeTransferEvent(CURRENT_BLOCK, CURRENT_BLOCK_TIME)
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(NEW_START_BLOCK + 1000n)
      jest.spyOn(ethereumService, 'getBlock').mockResolvedValue(event.block)
      jest.spyOn(ethereumService, 'getLogs').mockResolvedValue([])

      const eventCallback = jest.fn().mockResolvedValueOnce(true)
      const options = {
        startBlock: 0n,
        cron: '0 0 0 1 1 *',
        maxBlocksToProcess: 1000n,
        blockConfirmations: BLOCK_CONFIRMATIONS
      }

      // Register event listener
      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      // Process first 1000 blocks
      await service.runJob({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options
      })

      expect(await service.getEventsListeners()).toEqual([
        {
          jobName: JOB_NAME,
          chainId: CHAIN_ID_SEPOLIA,
          lastProcessedBlock: 1000n,
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date)
        }
      ])

      // change startBlock to 10000 and run again
      await service.runJob({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options: { ...options, startBlock: NEW_START_BLOCK }
      })

      expect(await service.getEventsListeners()).toEqual([
        {
          jobName: JOB_NAME,
          chainId: CHAIN_ID_SEPOLIA,
          lastProcessedBlock: NEW_START_BLOCK + 1000n - BLOCK_CONFIRMATIONS,
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date)
        }
      ])
    })
  })
})
