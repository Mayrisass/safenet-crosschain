import { ConfigModule } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import { ConfigSchema } from './config.schema'

describe('ConfigSchema', () => {
  it('should read and parse .env.test', async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          envFilePath: '.env.test',
          validate: (env) => ConfigSchema.parse(env),
          validationOptions: {
            abortEarly: true
          }
        })
      ],
      controllers: [],
      providers: []
    }).compile()

    expect(app).toBeDefined()
  })
})
