import { INestApplication } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { Job, QueueEvents } from 'bullmq'
import { setTimeout as sleep } from 'node:timers/promises'

import { TestConfigModule } from '../test/test-config.module'
import { QueueManager } from './queue.manager'
import { QueueAlreadyRegisteredError } from './queue.manager.error'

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

describe('QueueManager Integration', () => {
  let app: INestApplication
  let queueManager: QueueManager

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [TestConfigModule],
      providers: [QueueManager]
    }).compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    queueManager = app.get(QueueManager)
  })

  afterEach(async () => {
    // Close the app to close the workers
    await app.close()
  })

  it('should fail if the queue is already registered', async () => {
    const queueName = 'queue-test'

    // Register the queue
    await queueManager.registerQueue({ queueName, executor: jest.fn() })

    // Try to register the queue again
    await expect(queueManager.registerQueue({ queueName, executor: jest.fn() })).rejects.toThrow(
      QueueAlreadyRegisteredError
    )
  })

  it('should add a job to the queue, process it, and call the onCompleted callback', async () => {
    const queueName = 'queue-test'
    const jobName = 'job-test'
    const jobPayload = { foo: 'bar' }
    const jobResult = { success: true }

    const executor = jest.fn(async (data) => {
      expect(data).toEqual(jobPayload)
      return jobResult
    })

    // Register the queue
    const queue = await queueManager.registerQueue({
      queueName,
      executor,
      onCompleted: jest.fn(async (job, result) => {
        expect(job.id).toBeDefined()
        expect(job.name).toBe(jobName)
        expect(job.data).toEqual(jobPayload)
        expect(result).toEqual(jobResult)
      })
    })

    // Add a job to the queue
    const job = await queue.add(jobName, jobPayload)

    expect(job.id).toBeDefined() // Ensure the job was added
    expect(job.name).toBe(jobName)
    expect(job.data).toEqual(jobPayload)

    // Wait for job processing
    await waitForJobToComplete(job)

    expect(executor).toHaveBeenCalledWith(jobPayload)
  })

  it('should add a job to the queue, process it, and call the onFailed callback', async () => {
    const queueName = 'queue-test'
    const jobName = 'job-test'
    const jobPayload = { foo: 'bar' }

    const executor = jest.fn(async (data) => {
      expect(data).toEqual(jobPayload)
      throw new Error('Failed')
    })

    // Register the queue
    const queue = await queueManager.registerQueue({
      queueName,
      executor,
      onFailed: jest.fn(async (job, error) => {
        expect(job.name).toBe(jobName)
        expect(job.data).toEqual(jobPayload)
        expect(error.message).toBe('Failed')
      })
    })

    // Add a job to the queue
    const job = await queue.add(jobName, jobPayload)

    expect(job.id).toBeDefined() // Ensure the job was added
    expect(job.name).toBe(jobName)
    expect(job.data).toEqual(jobPayload)

    // Wait for job processing
    await waitForJobToComplete(job)

    expect(executor).toHaveBeenCalledWith(jobPayload)
  })
})
