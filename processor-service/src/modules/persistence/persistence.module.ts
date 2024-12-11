import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { AccountPersistence } from './account.persistence'
import { SafenetAccountEntity } from './entity/safenet-account.entity'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafenetTransactionEntity, SafenetTransactionFundsSettlementEntity } from './entity/safenet-transaction.entity'
import { SettlementPersistence } from './settlement.persistence'
import { TransactionPersistence } from './transaction.persistence'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SafenetTransactionEntity,
      SafenetAccountEntity,
      SafenetSafeEntity,
      SafenetTransactionFundsSettlementEntity
    ])
  ],
  providers: [TransactionPersistence, AccountPersistence, SettlementPersistence],
  controllers: [],
  exports: [TransactionPersistence, AccountPersistence, SettlementPersistence]
})
export class PersistenceModule {}
