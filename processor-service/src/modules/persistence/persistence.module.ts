import { Module } from '@nestjs/common'
import { TransactionPersistence } from './transaction.persistence'
import { SafenetTransactionEntity, SafenetTransactionFundsSettlementEntity } from './entity/safenet-transaction.entity'
import { TypeOrmModule } from '@nestjs/typeorm'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafePersistence } from './safe.persistence'
import { SettlementPersistence } from './settlement.persistence'

@Module({
  imports: [
    TypeOrmModule.forFeature([SafenetTransactionEntity, SafenetSafeEntity, SafenetTransactionFundsSettlementEntity])
  ],
  providers: [TransactionPersistence, SafePersistence, SettlementPersistence],
  controllers: [],
  exports: [TransactionPersistence, SafePersistence, SettlementPersistence]
})
export class PersistenceModule {}
