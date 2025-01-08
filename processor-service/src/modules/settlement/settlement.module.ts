import { Module } from '@nestjs/common'
import { SafeModule } from '@safe-global/safenet-nestjs-shared'

import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { QueueModule } from '../../libs/queue/queue.module'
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
