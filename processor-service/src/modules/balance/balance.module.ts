import { Module } from '@nestjs/common'
import { PersistenceModule } from '../persistence/persistence.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { BalanceService } from './balance.service'
import { BalanceController } from './balance.controller'

@Module({
  imports: [PersistenceModule, EthereumModule],
  providers: [BalanceService],
  controllers: [BalanceController],
  exports: [BalanceService]
})
export class BalanceModule {}
