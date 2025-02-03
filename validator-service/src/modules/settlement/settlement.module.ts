import { Module } from '@nestjs/common'
import { EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { SettlementService } from './settlement.service'

@Module({
  imports: [PersistenceModule, EthereumModule],
  providers: [SettlementService],
  controllers: [],
  exports: []
})
export class SettlementModule {}
