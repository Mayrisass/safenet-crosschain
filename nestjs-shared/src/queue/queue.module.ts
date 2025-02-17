import { DynamicModule, Module } from '@nestjs/common'

import { QueueManager } from './queue.manager'

export interface QueueModuleOptions {
  redisHost: string
  redisPort: number
}

@Module({})
export class QueueModule {
  static forRootAsync(options: {
    useFactory: (...args: any[]) => Promise<QueueModuleOptions> | QueueModuleOptions
    imports?: any[]
    inject?: any[]
  }): DynamicModule {
    return {
      module: QueueModule,
      global: true,
      imports: options.imports || [],
      providers: [
        {
          provide: 'QUEUE_MODULE_OPTIONS',
          useFactory: options.useFactory,
          inject: options.inject || []
        },
        QueueManager
      ],
      exports: [QueueManager]
    }
  }

  /**
   * For testing purposes, we need to randomize the queue name
   */
  static forTestAsync(options: {
    useFactory: (...args: any[]) => Promise<QueueModuleOptions> | QueueModuleOptions
    imports?: any[]
    inject?: any[]
  }): DynamicModule {
    return {
      module: QueueModule,
      global: true,
      imports: options.imports || [],
      providers: [
        {
          provide: 'QUEUE_MODULE_OPTIONS',
          useFactory: options.useFactory,
          inject: options.inject || []
        },
        {
          provide: QueueManager,
          useFactory: (queueModuleOptions: QueueModuleOptions) => {
            const queueManager = new QueueManager(queueModuleOptions)

            const originalRegisterQueue = queueManager.registerQueue

            // Override registerQueue to randomize the queue name
            queueManager.registerQueue = async (args: any) => {
              const queueName = `${args.queueName}-${Math.random().toString(36).substring(2, 15)}`
              return originalRegisterQueue.call(queueManager, { ...args, queueName })
            }

            return queueManager
          },
          inject: ['QUEUE_MODULE_OPTIONS']
        }
      ],
      exports: [QueueManager]
    }
  }
}
