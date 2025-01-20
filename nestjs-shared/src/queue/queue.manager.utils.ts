import { QueueEvents } from 'bullmq'
import { Job } from 'bullmq'
import { setTimeout as sleep } from 'node:timers/promises'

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
