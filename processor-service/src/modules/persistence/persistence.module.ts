import { Module } from '@nestjs/common'
import { TransactionPersistence } from './transaction.persistence'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TypeOrmModule } from '@nestjs/typeorm'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafePersistence } from './safe.persistence'

@Module({
  imports: [TypeOrmModule.forFeature([SafenetTransactionEntity, SafenetSafeEntity])],
  providers: [TransactionPersistence, SafePersistence],
  controllers: [],
  exports: [TransactionPersistence, SafePersistence]
})
export class PersistenceModule {}
