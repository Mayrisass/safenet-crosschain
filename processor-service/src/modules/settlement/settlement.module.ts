import { Module } from '@nestjs/common'
import { QueueModule, SafeModule, EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { RelayerModule } from '../relayer/relayer.module'
import { SettlementController } from './settlement.controller'
import { SettlementScheduler } from './settlement.scheduler'
import { SettlementService } from './settlement.service'

@Module({
  imports: [PersistenceModule, SafeModule, RelayerModule, EthereumModule, QueueModule],
  providers: [SettlementService, SettlementScheduler],
  controllers: [SettlementController],
  exports: []
})
export class SettlementModule {}
