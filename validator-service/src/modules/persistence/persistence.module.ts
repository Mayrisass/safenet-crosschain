import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { SafenetTransactionChallengeEntity } from './entity/safenet-transaction-challenge.entity'
import { SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { PersistenceService } from './persistence.service'

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SafenetTransactionEntity,
      SafenetTransactionDebitEntity,
      SafenetTransactionChallengeEntity
    ])
  ],
  providers: [PersistenceService],
  controllers: [],
  exports: [PersistenceService]
})
export class PersistenceModule {}
