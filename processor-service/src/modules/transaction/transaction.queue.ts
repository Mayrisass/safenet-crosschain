import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { QueueManager } from '@safe-global/safenet-nestjs-shared'
import { Job, Queue } from 'bullmq'

import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { TransactionService } from './transaction.service'

@Injectable()
export class TransactionQueue implements OnModuleInit {
  private readonly logger: Logger = new Logger(TransactionQueue.name)

  private queue!: Queue<ExecTransactionRequestDTO, SafenetTransactionEntity>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(QueueManager)
    private readonly queueManager: QueueManager,
    @Inject(TransactionService)
    private readonly transactionService: TransactionService
  ) {}

  async onModuleInit() {
    // Register queue to execute Safenet transactions
    this.queue = await this.queueManager.registerQueue<ExecTransactionRequestDTO, SafenetTransactionEntity>({
      queueName: 'safenet_transaction_queue',
      executor: this.onTransactionReceived.bind(this),
      config: {
        worker: {
          concurrency: 1
        }
      }
    })
  }

  /**
   * Add a request for Safenet transaction task to the queue
   * @param request ExecTransactionRequestDTO
   * @returns Job
   */
  async addTransactionToExecutionQueue(
    request: ExecTransactionRequestDTO
  ): Promise<Job<ExecTransactionRequestDTO, SafenetTransactionEntity>> {
    return this.queue.add('safenet_transaction_execution', request)
  }

  /**
   * Execute a Safenet transaction request
   * @param job Job
   * @returns SafenetTransactionEntity
   */
  async onTransactionReceived(request: ExecTransactionRequestDTO): Promise<SafenetTransactionEntity> {
    const result = await this.transactionService.execSafenetTransaction(request, { dryRun: false })
    return result as SafenetTransactionEntity
  }
}
