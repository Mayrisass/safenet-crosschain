import { Module } from '@nestjs/common'
import { SafeModule, EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { AccountController } from './account.controller'
import { AccountService } from './account.service'

@Module({
  imports: [PersistenceModule, EthereumModule, SafeModule],
  providers: [AccountService],
  controllers: [AccountController],
  exports: [AccountService]
})
export class AccountModule {}
