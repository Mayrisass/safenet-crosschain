import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Cron, CronExpression } from '@nestjs/schedule'

import { SettlementPersistence } from '../persistence/settlement.persistence'
import { SettlementService } from './settlement.service'

@Injectable()
export class SettlementScheduler {
  private readonly logger = new Logger(SettlementScheduler.name)
  private chainIds: Array<number>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SettlementService)
    private readonly settlementService: SettlementService,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
  }

  @Cron(CronExpression.EVERY_MINUTE) //TODO: Add to config
  async settleProcessingSafenetSettlements(): Promise<number> {
    this.logger.debug('settleProcessingSafenetSettlements')

    let settlementsProcessed = 0
    // Settle on all supported source chains
    for (const chainId of this.chainIds) {
      // Find all PROCESSING settlements
      const settlements = await this.settlementPersistence.getAllProcessingByChainId(chainId)
      this.logger.debug(`Found ${settlements.length} PROCESSING Settlements on chain ${chainId}`)

      // Run settlement flow
      await this.settlementService.executeSettlements(chainId, settlements)

      settlementsProcessed += settlements.length
    }

    return settlementsProcessed
  }
}
