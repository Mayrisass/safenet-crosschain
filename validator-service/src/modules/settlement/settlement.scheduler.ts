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
  async findAndQueueChallengesReadyForFinalization(): Promise<void> {
    this.logger.debug('findAndQueueChallengesReadyForFinalization')

    const challenges = await this.settlementService.findAllChallengesReadyForFinalization()

    this.logger.debug(`Found ${challenges.length} Pending Challenges`)
    if (challenges.length === 0) {
      return
    }

    // For each Pending Challenge: execute Transaction through Safenet
    for (const challenge of challenges) {
      await this.settlementService.finalizeChallenge(challenge)
    }
  }
}
