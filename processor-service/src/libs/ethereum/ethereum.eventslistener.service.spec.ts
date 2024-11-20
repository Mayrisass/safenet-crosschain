import { Test, TestingModule } from '@nestjs/testing'
import { SchedulerRegistry } from '@nestjs/schedule'
import { CronJob } from 'cron'
import { EthereumEventListenerService } from './ethereum.eventslistener.service'
import { CHAIN_ID_SEPOLIA } from '../test/test.utils'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { getRepositoryToken, TypeOrmModule } from '@nestjs/typeorm'
import { Log, parseAbiItem } from 'viem'
import { EthereumService } from './ethereum.service'
import { Repository } from 'typeorm'
import { TestDbModule } from '../test/test-db.module'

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

const cronJobs: Array<CronJob> = []

describe('EthereumEventListenerService', () => {
  let service: EthereumEventListenerService
  let repository: Repository<EventsListenerEntity>
  let ethereumService: EthereumService
  let schedulerRegistry: SchedulerRegistry

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [TestDbModule, TypeOrmModule.forFeature([EventsListenerEntity])],
      providers: [
        EthereumEventListenerService,
        {
          provide: SchedulerRegistry,
          useValue: {
            doesExist: jest.fn(),
            addCronJob: jest.fn().mockImplementation((_, c) => cronJobs.push(c))
          }
        },
        {
          provide: EthereumService,
          useValue: {
            getBlockNumber: jest.fn(),
            getLogs: jest.fn()
          }
        }
      ]
    }).compile()

    service = module.get<EthereumEventListenerService>(EthereumEventListenerService)
    repository = module.get<Repository<EventsListenerEntity>>(getRepositoryToken(EventsListenerEntity))
    ethereumService = module.get<EthereumService>(EthereumService)
    schedulerRegistry = module.get<SchedulerRegistry>(SchedulerRegistry)
  })

  afterAll(() => {
    // Stop all started cron jobs
    cronJobs.forEach((cron) => cron.stop())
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
