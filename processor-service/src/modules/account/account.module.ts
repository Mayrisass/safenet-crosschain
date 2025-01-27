import { Module } from '@nestjs/common'
import { SafeModule, EthereumModule, QueueModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { RelayerModule } from '../relayer/relayer.module'
import { AccountController } from './account.controller'
import { AccountService } from './account.service'

@Module({
  imports: [PersistenceModule, EthereumModule, SafeModule, RelayerModule, QueueModule],
  providers: [AccountService],
  controllers: [AccountController],
  exports: [AccountService]
})
export class AccountModule {}
