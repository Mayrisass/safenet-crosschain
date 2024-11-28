import { Test, TestingModule } from '@nestjs/testing'
import { QueueManager } from './queue.manager'
import { TestConfigModule } from '../test/test-config.module'
import { QueueAlreadyRegisteredError } from './queue.manager.error'
import { INestApplication } from '@nestjs/common'
import { setTimeout as sleep } from 'node:timers/promises'

// Wait time for job processing during tests
const WAIT_TIME_MS = 100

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
    const queue = await queueManager.registerQueue({ queueName, executor: jest.fn() })

    // Try to register the queue again
    await expect(queueManager.registerQueue({ queueName, executor: jest.fn() })).rejects.toThrow(
      QueueAlreadyRegisteredError
    )

    // Give worker time to launch
    // Note: This is a quick fix to avoid flaky tests
    await sleep(WAIT_TIME_MS)

    // Clean up the queue
    await queue.close()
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
    await sleep(WAIT_TIME_MS) // Give worker time to process

    expect(executor).toHaveBeenCalledWith(jobPayload)

    // Clean up the queue
    await queue.close()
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
    await sleep(WAIT_TIME_MS) // Give worker time to process

    expect(executor).toHaveBeenCalledWith(jobPayload)

    // Clean up the queue
    await queue.close()
  })
})
