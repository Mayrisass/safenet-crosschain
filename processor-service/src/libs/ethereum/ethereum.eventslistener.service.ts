import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { SchedulerRegistry } from '@nestjs/schedule'
import { InjectRepository } from '@nestjs/typeorm'
import { CronJob } from 'cron'
import { Repository } from 'typeorm'
import { Log } from 'viem'

import { EventsListenerConfig } from '../config/config.schema'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { EthereumService, EventDefinition } from './ethereum.service'

export type EventListenerOptions = EventsListenerConfig & { startBlock?: bigint }
export type OnEventCallback = (chainId: number, log: Log) => Promise<void>

@Injectable()
export class EthereumEventListenerService implements OnModuleDestroy {
  private logger: Logger = new Logger(EthereumEventListenerService.name)
  private readonly eventListenerConfig: Record<number, EventsListenerConfig>

  constructor(
    @Inject(ConfigService)
    configService: ConfigService,
    @InjectRepository(EventsListenerEntity)
    private readonly eventsListenerRepository: Repository<EventsListenerEntity>,
    @Inject(SchedulerRegistry)
    private readonly schedulerRegistry: SchedulerRegistry,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService
  ) {
    this.eventListenerConfig = configService.getOrThrow<Record<number, EventsListenerConfig>>('events_listener')
  }

  async onModuleDestroy() {
    // stop all jobs
    const jobs = this.schedulerRegistry.getCronJobs()
    jobs.forEach((_, jobName) => this.schedulerRegistry.deleteCronJob(jobName))
  }

  /**
   * Register an event listener and start polling for events
   * @param jobName - The name of the job
   * @param chainId - The chain id
   * @param callback - The callback function
   * @param eventDefinition - The event definition
   * @param options - The event listener options
   */
  async registerEventListener({
    jobName,
    chainId,
    onEventCallback,
    eventDefinition,
    options
  }: {
    jobName: string
    chainId: number
    onEventCallback: OnEventCallback
    eventDefinition: EventDefinition
    options?: EventListenerOptions
  }) {
    this.logger.log(`Registering event listener for job ${jobName} on chain ${chainId}`)

    // Merge options with default config
    const optionsFinal = { ...this.eventListenerConfig[chainId], ...options }

    const cronName = `${jobName}-${chainId}`

    // Remove existing job with the same name, if it already exists
    if (this.schedulerRegistry.doesExist('cron', cronName)) {
      this.schedulerRegistry.deleteCronJob(cronName)
    }

    // Create and schedule job
    const job = new CronJob(optionsFinal.cron, () =>
      this.runJob({ jobName, chainId, onEventCallback, eventDefinition, options: optionsFinal })
    )
    this.schedulerRegistry.addCronJob(cronName, job)

    // Start the job
    job.start()
  }

  /**
   * Run the job to poll new events from a block range
   * @param jobName - The name of the job
   * @param chainId - The chain id
   * @param onEventCallback - The callback function
   * @param eventDefinition - The event definition
   * @param options - The event listener options
   * @param config - The event listener config
   */
  async runJob({
    jobName,
    chainId,
    onEventCallback,
    eventDefinition,
    options
  }: {
    jobName: string
    chainId: number
    onEventCallback: OnEventCallback
    eventDefinition: EventDefinition
    options: EventListenerOptions
  }) {
    try {
      this.logger.log(`Running job ${jobName} on chain ${chainId}`)

      // get Latest block processed
      const lastBlockProcessed = await this.eventsListenerRepository.findOneBy({ jobName, chainId })

      // Determine the starting block
      let fromBlock: bigint
      if (!lastBlockProcessed) {
        fromBlock = options?.startBlock || 0n
      } else {
        fromBlock = lastBlockProcessed.lastProcessedBlock + 1n
      }

      // Determine the ending block
      const currentBlock = await this.ethereumService.getBlockNumber(chainId)
      // subtract blockConfirmations to avoid reorg risks
      let toBlock = currentBlock - options.blockConfirmations

      // Limit the number of blocks to process to avoid "Block range is too large" error
      if (toBlock - fromBlock > options.maxBlocksToProcess) {
        toBlock = fromBlock + options.maxBlocksToProcess
      }

      if (toBlock <= fromBlock) {
        this.logger.log(
          `Current block number is less than last processed block for job ${jobName} on chain ${chainId}: skipping`
        )
        return
      }

      // Pull events
      const events = await this.ethereumService.getLogs(chainId, { fromBlock, toBlock }, eventDefinition)
      this.logger.log({
        msg: `Found ${events.length} events`,
        chainId,
        jobName,
        fromBlock,
        toBlock
      })

      for (const event of events) {
        // TODO: Optimization: use Redis and BullMQ to process events in parallel with retry, backoff, concurrency limit, etc.
        // Trigger the callback
        await onEventCallback(chainId, event)

        // Update lastProcessedBlock after each event processed to avoid reprocessing the same event in case of failure
        await this.updateLastProcessedBlock(jobName, chainId, event.blockNumber!)
      }

      // Update the last processed block to the ending block after processing all events
      await this.updateLastProcessedBlock(jobName, chainId, toBlock)
    } catch (error) {
      this.logger.error(`Error processing job ${jobName} on chain ${chainId}: ${error}`)
    }
  }

  /**
   * Insert or Update the last processed block for a given job and chain
   * @param jobName - The name of the job
   * @param chainId - The chain id
   * @param blockNumber - The last processed block number
   */
  private async updateLastProcessedBlock(jobName: string, chainId: number, blockNumber: bigint) {
    await this.eventsListenerRepository.upsert(
      { jobName, chainId, lastProcessedBlock: blockNumber },
      { conflictPaths: ['jobName', 'chainId'] }
    )
  }
}
