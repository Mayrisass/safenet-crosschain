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

  @ApiOperation({ summary: 'Settle processing Safenet transactions' })
  @Post('/settleProcessingSafenetSettlements')
  @HttpCode(HttpStatus.OK)
  async settleProcessingSafenetSettlements(): Promise<{ count: number }> {
    const count = await this.settlementScheduler.settleProcessingSafenetSettlements()
    return { count }
  }
}
