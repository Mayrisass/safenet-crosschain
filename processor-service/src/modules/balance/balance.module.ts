import { Module } from '@nestjs/common'

import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { BalanceController } from './balance.controller'
import { BalanceService } from './balance.service'

@Module({
  imports: [PersistenceModule, EthereumModule],
  providers: [BalanceService],
  controllers: [BalanceController],
  exports: [BalanceService]
})
export class BalanceModule {}
