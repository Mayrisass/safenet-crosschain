import { Module } from '@nestjs/common'
import { EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { AccountModule } from '../account/account.module'
import { AllowanceModule } from '../allowance/allowance.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { BalanceController } from './balance.controller'
import { BalanceService } from './balance.service'

@Module({
  imports: [PersistenceModule, AccountModule, AllowanceModule, EthereumModule],
  providers: [BalanceService],
  controllers: [BalanceController],
  exports: [BalanceService]
})
export class BalanceModule {}
