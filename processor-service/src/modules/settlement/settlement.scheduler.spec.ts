import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'

import { TestDbModule } from '../../libs/test/test-db.module'
import { SettlementModule } from './settlement.module'

describe('SettlementScheduler', () => {
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestDbModule, SettlementModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()
  })

  afterEach(async () => {
    await app.close()
  })

  describe('initPendingSettlements', () => {
    it('TODO: Implement', () => {
      expect(true).toBe(true)
    })
  })
})
