import { Module } from '@nestjs/common'
import { QueueModule, SafeModule, EthereumModule, RelayerModule } from '@safe-global/safenet-nestjs-shared'

import { ChallengeModule } from '../challenge/challenge.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { SettlementController } from './settlement.controller'
import { SettlementEventsListener } from './settlement.events-listener'
import { SettlementScheduler } from './settlement.scheduler'
import { SettlementService } from './settlement.service'

@Module({
  imports: [PersistenceModule, SafeModule, RelayerModule, EthereumModule, QueueModule, ChallengeModule],
  providers: [SettlementService, SettlementScheduler, SettlementEventsListener],
  controllers: [SettlementController],
  exports: []
})
export class SettlementModule {}
