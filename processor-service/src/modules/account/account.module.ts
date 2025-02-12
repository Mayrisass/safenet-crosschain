import { forwardRef, Module } from '@nestjs/common'
import { SafeModule, EthereumModule, QueueModule, RelayerModule } from '@safe-global/safenet-nestjs-shared'

import { AllowanceModule } from '../allowance/allowance.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { AccountController } from './account.controller'
import { AccountEventsListener } from './account.events-listener'
import { AccountService } from './account.service'

@Module({
  imports: [
    PersistenceModule,
    // AllowanceModule (AllowanceService) is required by the AccountService (which requires the AccountModule)
    forwardRef(() => AllowanceModule),
    EthereumModule,
    SafeModule,
    RelayerModule,
    QueueModule
  ],
  providers: [AccountService, AccountEventsListener],
  controllers: [AccountController],
  exports: [AccountService]
})
export class AccountModule {}
