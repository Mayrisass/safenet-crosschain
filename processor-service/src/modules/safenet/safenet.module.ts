import { Module } from '@nestjs/common'
import { SafenetService } from './safenet.service'
import { SafenetController } from './safenet.controller'
import { PersistenceModule } from '../persistence/persistence.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { SafeModule } from '../../libs/safe/safe.module'
import { SafenetScheduler } from './safenet.scheduler'

@Module({
  imports: [PersistenceModule, EthereumModule, SafeModule],
  providers: [SafenetService, SafenetScheduler],
  controllers: [SafenetController],
  exports: [SafenetService]
})
export class SafenetModule {}
