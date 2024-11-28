import { Module } from '@nestjs/common'
import { PersistenceModule } from '../persistence/persistence.module'
import { SettlementService } from './settlement.service'
import { SettlementScheduler } from './settlement.scheduler'
import { SafeModule } from '../../libs/safe/safe.module'
import { RelayerModule } from '../relayer/relayer.module'
import { SettlementController } from './settlement.controller'

@Module({
  imports: [PersistenceModule, SafeModule, RelayerModule],
  providers: [SettlementService, SettlementScheduler],
  controllers: [SettlementController],
  exports: []
})
export class SettlementModule {}
