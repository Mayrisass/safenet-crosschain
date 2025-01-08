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

  @ApiOperation({ summary: 'Settle pending debits' })
  @Post('/initPendingSettlements')
  @HttpCode(HttpStatus.OK)
  async initPendingSettlements(): Promise<void> {
    await this.settlementScheduler.initPendingSettlements()
  }
}
