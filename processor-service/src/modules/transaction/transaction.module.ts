import { Module } from '@nestjs/common'
import { SafeModule, EthereumModule, QueueModule, RelayerModule } from '@safe-global/safenet-nestjs-shared'

import { AccountModule } from '../account/account.module'
import { BalanceModule } from '../balance/balance.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { SimulationModule } from '../simulation/simulation.module'
import { TransactionController } from './transaction.controller'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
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
    SimulationModule
  ],
  providers: [TransactionService, TransactionScheduler, TransactionMultisigTxParser],
  controllers: [TransactionController],
  exports: [TransactionService]
})
export class TransactionModule {}
