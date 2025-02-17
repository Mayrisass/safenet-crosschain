import { Inject, Injectable, Logger } from '@nestjs/common'
import { Cron } from '@nestjs/schedule'

import { SettlementService } from './settlement.service'

@Injectable()
export class SettlementScheduler {
  private readonly logger = new Logger(SettlementScheduler.name)

  constructor(
    @Inject(SettlementService)
    private readonly settlementService: SettlementService
  ) {}

  @Cron('0 * * * * *') // Every minute at 0 seconds
  async initPendingSettlements(): Promise<void> {
    const debits = await this.settlementService.findAllReadyDebits()
    for (const debit of debits) {
      await this.settlementService.addToInitQueue(debit.id)
    }
  }

  @Cron('30 * * * * *') // Every minute at 30 seconds
  async executeSettlements(): Promise<void> {
    const debits = await this.settlementService.findAllProvenOrInitiatedDebitsWithChallengePeriodPassed()
    for (const debit of debits) {
      await this.settlementService.addToExecuteQueue(debit.id)
    }
  }
}
