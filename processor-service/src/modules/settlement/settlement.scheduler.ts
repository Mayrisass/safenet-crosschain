import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'

import { SettlementService } from './settlement.service'

@Injectable()
export class SettlementScheduler {
  private readonly logger = new Logger(SettlementScheduler.name)
  private chainIds: Array<number>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SettlementService)
    private readonly settlementService: SettlementService
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
  }

  @Cron(CronExpression.EVERY_MINUTE)
  async initPendingSettlements(): Promise<number> {
    this.logger.debug('initPendingSettlements')

    //TODO: Implement settlement logic

    return 0
  }
}
