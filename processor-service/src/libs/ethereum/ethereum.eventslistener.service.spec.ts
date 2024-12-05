import { createMock, DeepMocked } from '@golevelup/ts-jest'
import { SchedulerRegistry } from '@nestjs/schedule'
import { Test, TestingModule } from '@nestjs/testing'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import { CronJob } from 'cron'
import { Repository } from 'typeorm'
import { Log, parseAbiItem } from 'viem'

import { TestDbModule } from '../test/test-db.module'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { EthereumEventListenerService } from './ethereum.eventslistener.service'
import { EthereumService } from './ethereum.service'

const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

const JOB_NAME = 'erc20-transfer'
const EVENT_DEFINITION = {
  event: parseAbiItem('event Transfer(address indexed from, address indexed to, uint256 value)')
}
const START_BLOCK = 100n
const CURRENT_BLOCK = 200n
const BLOCK_CONFIRMATIONS = 10n

const makeTransferEvent = (blockNumber: bigint) =>
  ({
    eventName: 'Transfer',
    args: {
      from: '0x0000000000000000000000000000000000000001',
      to: '0x0000000000000000000000000000000000000002',
      value: 1000000000000000000n
    },
    address: '0x0000000000000000000000000000000000000003',
    blockHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
    blockNumber,
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [
      '0x1151116914515bc0891ff9047a6cb32cf902546f83066499bcf8ba33d2353fa2',
      '0x0000000000000000000000000000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000000000000000000000000000',
      '0x0000000000000000000000000000000000000000000000000000000000000000'
    ],
    transactionHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
    transactionIndex: 50
  }) as Log

describe('EthereumEventListenerService', () => {
  let testingModule: TestingModule
  let service: EthereumEventListenerService
  let repository: Repository<EventsListenerEntity>
  let ethereumService: DeepMocked<EthereumService>
  let schedulerRegistry: SchedulerRegistry

  beforeEach(async () => {
    testingModule = await Test.createTestingModule({
      imports: [TestDbModule, TypeOrmModule.forFeature([EventsListenerEntity])],
      providers: [EthereumEventListenerService, SchedulerRegistry]
    })
      .useMocker(createMock)
      .compile()

    service = testingModule.get<EthereumEventListenerService>(EthereumEventListenerService)
    repository = testingModule.get<Repository<EventsListenerEntity>>(getRepositoryToken(EventsListenerEntity))
    ethereumService = testingModule.get(EthereumService)
    schedulerRegistry = testingModule.get(SchedulerRegistry)
  })

  afterEach(async () => {
    await testingModule.close()
  })

  describe('registerEventListener', () => {
    it('should register an event listener in the SchedulerRegistry and record the last processed block', async () => {
      const addCronJobSpy = jest.spyOn(schedulerRegistry, 'addCronJob')

      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: jest.fn(),
        eventDefinition: EVENT_DEFINITION,
        options: {
          startBlock: START_BLOCK,
          cron: '0 * * * * *',
          maxBlocksToProcess: 1000n,
          blockConfirmations: BLOCK_CONFIRMATIONS
        }
      })

      expect(addCronJobSpy).toHaveBeenCalledWith(`${JOB_NAME}-${CHAIN_ID_SEPOLIA}`, expect.any(CronJob))
    })
  })

  describe('runJob', () => {
    it('should execute job logic', async () => {
      const event = makeTransferEvent(CURRENT_BLOCK)
      jest.spyOn(ethereumService, 'getBlockNumber').mockResolvedValue(CURRENT_BLOCK)
      jest.spyOn(ethereumService, 'getLogs').mockResolvedValue([event])

      const eventCallback = jest.fn()

      // Register event listener
      await service.registerEventListener({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options: {
          startBlock: START_BLOCK,
          cron: '0 * * * * *',
          maxBlocksToProcess: 1000n,
          blockConfirmations: BLOCK_CONFIRMATIONS
        }
      })

      // Run job
      await service.runJob({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        onEventCallback: eventCallback,
        eventDefinition: EVENT_DEFINITION,
        options: {
          startBlock: START_BLOCK,
          cron: '0 * * * * *',
          maxBlocksToProcess: 1000n,
          blockConfirmations: BLOCK_CONFIRMATIONS
        }
      })

      expect(eventCallback).toHaveBeenCalledTimes(1)
      expect(eventCallback).toHaveBeenCalledWith(CHAIN_ID_SEPOLIA, event)
      expect(await repository.findOneBy({ jobName: JOB_NAME, chainId: CHAIN_ID_SEPOLIA })).toEqual({
        jobName: JOB_NAME,
        chainId: CHAIN_ID_SEPOLIA,
        lastProcessedBlock: CURRENT_BLOCK - BLOCK_CONFIRMATIONS,
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date)
      })
    })
  })
})
