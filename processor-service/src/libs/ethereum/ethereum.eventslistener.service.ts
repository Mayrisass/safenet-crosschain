import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { InjectRepository } from '@nestjs/typeorm'
import { DomainException } from '@safe-global/safenet-nestjs-shared'
import { CronJob } from 'cron'
import { Repository } from 'typeorm'
import { Abi, AbiEvent } from 'viem'

import { EventsListenerConfig } from '../config/config.schema'
import { Maybe } from '../types'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { EthereumService, EventDefinition, Event } from './ethereum.service'

export type EventListenerOptions = EventsListenerConfig & { startBlock?: bigint }
export type OnEventCallback<
  TAbiEvent extends Maybe<AbiEvent>,
  TAbi extends Maybe<Abi>,
  TEventName extends Maybe<string>
> = (event: Event<TAbi, TEventName, TAbiEvent>) => Promise<void>

@Injectable()
export class EthereumEventListenerService implements OnModuleDestroy {
  private logger: Logger = new Logger(EthereumEventListenerService.name)
  private readonly eventListenerConfig: Record<number, EventsListenerConfig>
  private readonly registry: Map<string, CronJob> = new Map()

  constructor(
    @Inject(ConfigService)
    configService: ConfigService,
    @InjectRepository(EventsListenerEntity)
    private readonly eventsListenerRepository: Repository<EventsListenerEntity>,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService
  ) {
    this.eventListenerConfig = configService.getOrThrow<Record<number, EventsListenerConfig>>('events_listener')
  }

  async onModuleDestroy() {
    // Stop all jobs
    this.registry.forEach((job, cronName) => {
      job.stop()
      this.registry.delete(cronName)
    })
  }

  /**
   * Register an event listener and start polling for events
   * Note: a generic type <Abi, EventName, AbiEvent> is accepted to parse the event received (via events.args)
   * only work when using a single event (eventDefinition.event rather than eventDefinition.events)
   * @param jobName - The name of the job
   * @param chainId - The chain id
   * @param onEventCallback - The callback function
   * @param eventDefinition - The event definition
   * @param options - Override some event listener default options (this.eventListenerConfig)
   */
  async registerEventListener<
    TAbi extends Maybe<Abi> = undefined,
    TEventName extends Maybe<string> = undefined,
    TAbiEvent extends Maybe<AbiEvent> = undefined
  >({
    jobName,
    chainId,
    onEventCallback,
    eventDefinition,
    options
  }: {
    jobName: string
    chainId: number
    onEventCallback: OnEventCallback<TAbiEvent, TAbi, TEventName>
    eventDefinition: EventDefinition<TAbiEvent, TAbi, TEventName>
    options?: Partial<EventListenerOptions>
  }) {
    this.logger.log(`Registering event listener for job ${jobName} on chain ${chainId}`)

    // Merge options with default config
    const optionsFinal = { ...this.eventListenerConfig[chainId], ...options }

    const cronName = `${jobName}-${chainId}`

    // Remove existing job with the same name, if it already exists
    if (this.registry.has(cronName)) {
      this.registry.get(cronName)?.stop()
      this.registry.delete(cronName)
    }

    // Create job
    const job = new CronJob(optionsFinal.cron, () =>
      this.runJob({ jobName, chainId, onEventCallback, eventDefinition, options: optionsFinal })
    )

    // Add job to registry
    this.registry.set(cronName, job)

    // Start job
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
  async runJob<TAbi extends Maybe<Abi>, TEventName extends Maybe<string>, TAbiEvent extends Maybe<AbiEvent>>({
    jobName,
    chainId,
    onEventCallback,
    eventDefinition,
    options
  }: {
    jobName: string
    chainId: number
    onEventCallback: OnEventCallback<TAbiEvent, TAbi, TEventName>
    eventDefinition: EventDefinition<TAbiEvent, TAbi, TEventName>
    options: EventListenerOptions
  }) {
    try {
      this.logger.log(`Running job ${jobName} on chain ${chainId}`)

      // get Latest block processed
      const lastBlockProcessed = await this.eventsListenerRepository.findOneBy({ jobName, chainId })

      // Determine the starting block
      const startBlock = options.startBlock ?? 0n
      const lastProcessedBlock = lastBlockProcessed ? lastBlockProcessed.lastProcessedBlock + 1n : 0n
      const fromBlock = startBlock > lastProcessedBlock ? startBlock : lastProcessedBlock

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
        // TODO: Optimization: use Redis and BullMQ to process events in parallel with ret

        // Trigger the callback
        await this.processEvent(chainId, event, onEventCallback)

        // Update lastProcessedBlock after each event processed to avoid reprocessing the same event in case of failure
        await this.updateLastProcessedBlock(jobName, chainId, event.blockNumber!)
      }

      // Update the last processed block to the ending block after processing all events
      await this.updateLastProcessedBlock(jobName, chainId, toBlock)
    } catch (error) {
      this.logger.error(`Error processing job ${jobName} on chain ${chainId}: ${error}`)
      throw error
    }
  }

  /**
   * Process an event and catch any DomainException to avoid stopping the job
   * @param chainId - The chain id
   * @param event - The event
   * @param onEventCallback - The callback function
   * @returns true if the events were processed successfully, false otherwise
   */
  private async processEvent<
    TAbi extends Maybe<Abi>,
    TEventName extends Maybe<string>,
    TAbiEvent extends Maybe<AbiEvent>
  >(
    chainId: number,
    event: Event<TAbi, TEventName, TAbiEvent>,
    onEventCallback: OnEventCallback<TAbiEvent, TAbi, TEventName>
  ) {
    try {
      // Get block
      const block = await this.ethereumService.getBlock(chainId, event.blockNumber!)

      // Trigger the callback
      await onEventCallback({ ...event, block, chainId })
    } catch (error) {
      if (error instanceof DomainException) {
        // if business exception, log and skip
        this.logger.error({ msg: `Error processing event: ${error.message}`, ...error.context })
      } else {
        // Rethrow technical/unexpected exceptions to stop the task and try again at next cron run
        throw error
      }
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

  /**
   * Get all events listeners
   * @returns All events listeners
   */
  async getEventsListeners(): Promise<Array<EventsListenerEntity>> {
    return await this.eventsListenerRepository.find()
  }
}
