import { forwardRef, Module } from '@nestjs/common'
import { SafeModule, EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { AccountModule } from '../account/account.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { AllowanceEventsListener } from './allowance.events-listener'
import { AllowanceService } from './allowance.service'

@Module({
  imports: [
    PersistenceModule,
    // AccountModule (AccountService) is required by the AllowanceModule (which requires the AccountModule)
    forwardRef(() => AccountModule),
    EthereumModule,
    SafeModule
  ],
  providers: [AllowanceService, AllowanceEventsListener],
  controllers: [],
  exports: [AllowanceService]
})
export class AllowanceModule {}
