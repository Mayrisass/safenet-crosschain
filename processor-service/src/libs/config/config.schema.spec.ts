import { ConfigModule } from '@nestjs/config'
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
})
