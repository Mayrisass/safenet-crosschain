import { Test, TestingModule } from '@nestjs/testing'
import { SampleController } from './sample.controller'
import { SampleService } from './sample.service'
import { SampleEntity } from './entities/sample.entity'
import { TEST_CONFIG, TEST_DB_CONFIG } from '../../libs/test/test.utils'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'

describe('SampleController', () => {
  let sampleController: SampleController

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot(TEST_CONFIG),
        TypeOrmModule.forRoot(TEST_DB_CONFIG),
        TypeOrmModule.forFeature([SampleEntity])
      ],
      controllers: [SampleController],
      providers: [SampleService]
    }).compile()

    sampleController = app.get<SampleController>(SampleController)
  })

  describe('root', () => {
    it('should return "Hello World!"', () => {
      expect(sampleController.hello()).toBe('Hello World!')
    })

    it('should return my message"', () => {
      const msg = 'Hey'
      expect(sampleController.log(msg)).toBe(msg)
    })

    it('should return 3000"', () => {
      expect(sampleController.getConfig('PORT')).toBe('3000')
    })

    it('should add a new message and read it', async () => {
      const message = 'hello'

      const entity = await sampleController.addMessage({ message })
      expect(entity.message).toBe(message)
      expect(entity.id).toEqual(expect.any(Number))
      expect(new Date(entity.createdAt as string)).toEqual(expect.any(Date))

      const response = await sampleController.readMessages()
      expect(response.length).toBe(1)
      expect(response[0].message).toBe(message)
      expect(response[0].id).toEqual(expect.any(Number))
      expect(new Date(response[0].createdAt as string)).toEqual(expect.any(Date))
    })

    it('should return []', async () => {
      const response = await sampleController.readMessages()
      expect(response.length).toBe(0)
    })
  })
})
