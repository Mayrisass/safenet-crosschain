import { ConfigModule, ConfigService } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import { load as loadConfig } from '@safe-global/safenet-nestjs-shared'

import { ConfigSchema } from './config.schema'

describe('ConfigSchema', () => {
  it('should read and parse .env.test', async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          load: [loadConfig('.env.test.yaml', ConfigSchema)]
        })
      ],
      controllers: [],
      providers: []
    }).compile()

    expect(app).toBeDefined()
  })

  it('should override config values with env variables', async () => {
    process.env.SAFENET_DB_POSTGRESQL_HOST = 'test-db.example.com'
    process.env.SAFENET_REDIS_HOST = 'test-redis.example.com'

    const app: TestingModule = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ load: [loadConfig('.env.test.yaml', ConfigSchema)] })]
    }).compile()

    const configService = app.get(ConfigService)

    const dbHost = configService.get('db.postgresql.host')
    expect(dbHost).toBe('test-db.example.com')

    const redisHost = configService.get('redis.host')
    expect(redisHost).toBe('test-redis.example.com')
  })
})
