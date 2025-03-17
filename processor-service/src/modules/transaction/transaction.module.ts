import { Module } from '@nestjs/common'
import { SafeModule, EthereumModule, QueueModule, RelayerModule } from '@safe-global/safenet-nestjs-shared'

import { AccountModule } from '../account/account.module'
import { AllowanceModule } from '../allowance/allowance.module'
import { BalanceModule } from '../balance/balance.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { SimulationModule } from '../simulation/simulation.module'
import { TransactionController } from './transaction.controller'
import { TransactionEventsListener } from './transaction.events-listener'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import { TransactionQueue } from './transaction.queue'
import { TransactionScheduler } from './transaction.scheduler'
import { TransactionService } from './transaction.service'

@Module({
  imports: [
    PersistenceModule,
    EthereumModule,
    SafeModule,
    AccountModule,
    BalanceModule,
    RelayerModule,
    QueueModule,
    SimulationModule,
    AllowanceModule
  ],
  providers: [
    TransactionService,
    TransactionScheduler,
    TransactionMultisigTxParser,
    TransactionQueue,
    TransactionEventsListener
  ],
  controllers: [TransactionController],
  exports: [TransactionService, TransactionQueue]
})
export class TransactionModule {}
