import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'
import { SafeModule, EthereumModule, QueueModule } from '@safe-global/safenet-nestjs-shared'

import { AccountModule } from '../account/account.module'
import { BalanceModule } from '../balance/balance.module'
import { PersistenceModule } from '../persistence/persistence.module'
import { RelayerModule } from '../relayer/relayer.module'
import { SimulationModule } from '../simulation/simulation.module'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { RecipientSignatureRequestEntity } from './guarantee/recipientsignature/recipientsignature.request.entity'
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
    TypeOrmModule.forFeature([RecipientSignatureRequestEntity]),
    SimulationModule
  ],
  providers: [
    TransactionService,
    TransactionScheduler,
    TransactionMultisigTxParser,
    NoContractRecipientGuaranteeCheck,
    NoDelegateCallGuaranteeCheck,
    RecipientSignatureGuaranteeCheck
  ],
  controllers: [TransactionController, RecipientSignatureGuaranteeCheck],
  exports: [TransactionService]
})
export class TransactionModule {}
