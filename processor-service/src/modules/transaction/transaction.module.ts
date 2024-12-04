import { Module } from '@nestjs/common'
import { PersistenceModule } from '../persistence/persistence.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { SafeModule } from '../../libs/safe/safe.module'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { TypeOrmModule } from '@nestjs/typeorm'
import { RecipientSignatureRequestEntity } from './guarantee/recipientsignature/recipientsignature.request.entity'
import { AccountModule } from '../account/account.module'
import { BalanceModule } from '../balance/balance.module'
import { RelayerModule } from '../relayer/relayer.module'
import { TransactionScheduler } from './transaction.scheduler'
import { TransactionService } from './transaction.service'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import { TransactionController } from './transaction.controller'
import { QueueModule } from '../../libs/queue/queue.module'

@Module({
  imports: [
    PersistenceModule,
    EthereumModule,
    SafeModule,
    AccountModule,
    BalanceModule,
    RelayerModule,
    QueueModule,
    TypeOrmModule.forFeature([RecipientSignatureRequestEntity])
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
