import { Inject, Injectable, Logger } from '@nestjs/common'
import { Cron, CronExpression } from '@nestjs/schedule'

import { SettlementService } from './settlement.service'

@Injectable()
export class SettlementScheduler {
  private readonly logger = new Logger(SettlementScheduler.name)

  constructor(
    @Inject(SettlementService)
    private readonly settlementService: SettlementService
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async initPendingSettlements(): Promise<void> {
    const debits = await this.settlementService.findAllReadyDebits()
    for (const debit of debits) {
      await this.settlementService.addToSettlementQueue(debit.id)
    }
  }
}
