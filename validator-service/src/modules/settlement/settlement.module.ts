import { Module } from '@nestjs/common'
import { EthereumModule, RelayerModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { SettlementEventsListener } from './settlement.events-listener'
import { SettlementScheduler } from './settlement.scheduler'
import { SettlementService } from './settlement.service'

@Module({
  imports: [PersistenceModule, EthereumModule, RelayerModule],
  providers: [SettlementService, SettlementEventsListener, SettlementScheduler],
  controllers: [],
  exports: []
})
export class SettlementModule {}
