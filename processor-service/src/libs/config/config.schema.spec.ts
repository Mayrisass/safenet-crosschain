import { ConfigModule } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'

import { load } from './config.loader'

describe('ConfigSchema', () => {
  it('should read and parse .env.test', async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          load: [load('.env.test.yaml')]
        })
      ],
      controllers: [],
      providers: []
    }).compile()

    expect(app).toBeDefined()
  })
})
