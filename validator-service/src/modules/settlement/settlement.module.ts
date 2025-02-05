import { Module } from '@nestjs/common'
import { EthereumModule, RelayerModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { SettlementService } from './settlement.service'

@Module({
  imports: [PersistenceModule, EthereumModule, RelayerModule],
  providers: [SettlementService],
  controllers: [],
  exports: []
})
export class SettlementModule {}
