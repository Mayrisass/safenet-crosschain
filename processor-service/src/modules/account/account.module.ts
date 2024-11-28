import { Module } from '@nestjs/common'
import { PersistenceModule } from '../persistence/persistence.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { AccountService } from './account.service'
import { AccountController } from './account.controller'

@Module({
  imports: [PersistenceModule, EthereumModule],
  providers: [AccountService],
  controllers: [AccountController],
  exports: [AccountService]
})
export class AccountModule {}
