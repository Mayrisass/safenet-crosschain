import { ConfigService } from '@nestjs/config'
import { QueueEvents } from 'bullmq'
import { Job } from 'bullmq'
import { setTimeout as sleep } from 'node:timers/promises'

import { QueueManager } from './queue.manager'

/**
/**
 * Helper function to wait for a job to complete in tests
 * @param job
 */
export const waitForJobToComplete = async (job: Job): Promise<void> => {
  // Initial delay to allow job to be added to the queue (to avoid race conditions)
  await sleep(200)

  const queueEvents = new QueueEvents(job.queueName, {
    connection: {
      host: 'localhost', // test redis host
      port: 6389 // test redis port
    }
  })

  try {
    await job.waitUntilFinished(queueEvents)
  } catch (_error) {
    //do nothing in case the job fails
  } finally {
    await queueEvents.close()
  }
}

/**
 * QueueManager Test Factory to randomize queue names
 */
export const QueueManagerTestFactory = {
  inject: [ConfigService],
  factory: (configService: ConfigService) => {
    const queueManager = new QueueManager(configService)
    const originalRegisterQueue = queueManager.registerQueue

    // Override registerQueue to randomize the queue name
    queueManager.registerQueue = async (args: any) => {
      const queueName = `${args.queueName}-${Math.random().toString(36).substring(2, 15)}`
      return originalRegisterQueue.call(queueManager, { ...args, queueName })
    }

    return queueManager
  }
}
