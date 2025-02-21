import { INestApplication } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'

import { AppModule } from '../src/app.module'
import { DbModule } from '../src/libs/db/db.module'
import { TestDbModule } from '../src/libs/test/test.module'
import { TestConfigModule } from '../src/libs/test/test.module'

describe('AppModule (e2e)', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule]
    })
      .overrideModule(ConfigModule)
      .useModule(TestConfigModule)
      .overrideModule(DbModule)
      .useModule(TestDbModule)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  it('should start the app correctly', async () => {
    expect(app).toBeDefined()
  })
})
