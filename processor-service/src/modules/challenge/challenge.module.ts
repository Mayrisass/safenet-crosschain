import { Module } from '@nestjs/common'
import { EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { TransactionModule } from '../transaction/transaction.module'
import { ChallengeEventsListener } from './challenge.events-listener'
import { ChallengeService } from './challenge.service'

@Module({
  imports: [PersistenceModule, EthereumModule, TransactionModule],
  providers: [ChallengeService, ChallengeEventsListener],
  controllers: [],
  exports: [ChallengeService]
})
export class ChallengeModule {}
