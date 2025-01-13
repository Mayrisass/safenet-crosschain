import { Controller, HttpCode, HttpStatus, Inject, Post } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'

import { SettlementScheduler } from './settlement.scheduler'

@Controller('settlement')
@ApiTags('Settlement')
export class SettlementController {
  constructor(
    @Inject(SettlementScheduler)
    private readonly settlementScheduler: SettlementScheduler
  ) {}

  /**
   * This is an endpoint to facilitate e2e tests and trigger the scheduler
   * TODO: Should be using a `DevOnlyGuard` (see https://github.com/nestjs/nest/issues/10700#issuecomment-1346823401)
   */
  @ApiOperation({ summary: 'Initiate pending debits (dev/test only)' })
  @Post('/initPendingSettlements')
  @HttpCode(HttpStatus.OK)
  async initPendingSettlements(): Promise<void> {
    await this.settlementScheduler.initPendingSettlements()
  }

  /**
   * This is an endpoint to facilitate e2e tests and trigger the scheduler
   * TODO: Should be using a `DevOnlyGuard` (see https://github.com/nestjs/nest/issues/10700#issuecomment-1346823401)
   */
  @ApiOperation({ summary: 'Execute pending debits (dev/test only)' })
  @Post('/executeSettlements')
  @HttpCode(HttpStatus.OK)
  async executeSettlements(): Promise<void> {
    await this.settlementScheduler.executeSettlements()
  }
}
