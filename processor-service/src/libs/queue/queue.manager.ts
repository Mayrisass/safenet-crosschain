import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { ConnectionOptions, DefaultJobOptions, Job, Queue, Worker, WorkerOptions } from 'bullmq'

import { QueueAlreadyRegisteredError } from './queue.manager.error'

@Injectable()
export class QueueManager implements OnModuleDestroy {
  private readonly logger = new Logger(QueueManager.name)

  private readonly connection: ConnectionOptions
  private readonly registry: Map<string, { worker: Worker; queue: Queue }> = new Map()

  constructor(
    @Inject(ConfigService)
    configService: ConfigService
  ) {
    this.connection = {
      host: configService.getOrThrow<string>('redis.host'),
      port: configService.getOrThrow<number>('redis.port'),
      // Graceful shutdown
      // Prevent the worker from being stuck in a loop during tests
      enableReadyCheck: false,
      maxRetriesPerRequest: null
    }
  }

  async onModuleDestroy() {
    // Close all workers and queues gracefully
    try {
      for (const { worker, queue } of this.registry.values()) {
        // Wait for the worker to be ready
        await worker.waitUntilReady()
        // Close the worker
        await worker.close()
        // Wait for the queue to be ready
        await queue.waitUntilReady()
        // Close the queue
        await queue.close()

        this.registry.delete(queue.name)
      }
    } catch (error) {
      this.logger.error({ msg: 'Error closing worker or queue', error })
    }
  }

  /**
   * Register a queue with the associated worker
   * @param queueName - The name of the queue
   * @param executor - The function to execute for each job
   * @param onComplete - The function to call when a job is completed
   * @param onFailed - The function to call when a job is failed
   * @param config - The configuration for the queue and worker
   */
  async registerQueue<DataType = any, ReturnType = any>({
    queueName,
    executor,
    onCompleted,
    onFailed,
    config
  }: {
    queueName: string
    executor: (data: DataType) => Promise<ReturnType>
    onCompleted?: (job: Job<DataType, ReturnType>, result: ReturnType) => Promise<void>
    onFailed?: (job: Job<DataType, ReturnType>, error: Error) => Promise<void>
    config?: { worker?: Omit<WorkerOptions, 'connection'>; job?: DefaultJobOptions }
  }): Promise<Queue<DataType, ReturnType>> {
    this.logger.log({ msg: 'Registering queue', queueName })

    if (this.registry.has(queueName)) {
      throw new QueueAlreadyRegisteredError(queueName)
    }

    // Setup the queue
    const queue = new Queue<DataType, ReturnType>(queueName, {
      connection: this.connection,
      defaultJobOptions: config?.job
    })

    // Setup the worker
    const worker = new Worker<DataType, ReturnType>(
      queueName,
      async (job: Job<DataType, ReturnType>): Promise<ReturnType> => {
        this.logger.debug({ msg: 'Processing job', job })
        return executor(job.data)
      },
      {
        connection: this.connection,
        ...config?.worker
      }
    )

    worker.on('completed', async (job: Job<DataType, ReturnType>, result: ReturnType): Promise<void> => {
      this.logger.debug({ msg: 'Job completed', job, result })
      if (onCompleted) await onCompleted(job, result)
    })

    worker.on('failed', async (job: Job<DataType, ReturnType> | undefined, error: Error): Promise<void> => {
      this.logger.error({ msg: 'Job failed', job, error })
      if (job && onFailed) await onFailed(job, error)
    })

    worker.on('error', (error: Error): void => {
      this.logger.error({ msg: 'Worker error', queueName, error: error.message })
    })

    queue.on('error', (error: Error): void => {
      this.logger.error({ msg: 'Queue error', queueName, error: error.message })
    })

    // Add worker and queue to the map
    this.registry.set(queueName, { worker, queue })

    return queue
  }
}
