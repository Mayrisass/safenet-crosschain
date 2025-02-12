import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { AccountPersistence } from './account.persistence'
import { AllowancePersistence } from './allowance.persistence'
import { ChallengePersistence } from './challenge.persistence'
import { SafenetAccountEntity } from './entity/safenet-account.entity'
import { SafenetAllowanceEntity } from './entity/safenet-allowance.entity'
import { SafenetAccountGuaranteeEntity } from './entity/safenet-guarantee.entity'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafenetTransactionChallengeEntity } from './entity/safenet-transaction-challenge.entity'
import { SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { SettlementPersistence } from './settlement.persistence'
import { TransactionPersistence } from './transaction.persistence'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SafenetTransactionEntity,
      SafenetAccountEntity,
      SafenetSafeEntity,
      SafenetAccountGuaranteeEntity,
      SafenetTransactionDebitEntity,
      SafenetAllowanceEntity,
      SafenetTransactionChallengeEntity
    ])
  ],
  providers: [
    TransactionPersistence,
    AccountPersistence,
    SettlementPersistence,
    AllowancePersistence,
    ChallengePersistence
  ],
  controllers: [],
  exports: [
    TransactionPersistence,
    AccountPersistence,
    SettlementPersistence,
    AllowancePersistence,
    ChallengePersistence
  ]
})
export class PersistenceModule {}
