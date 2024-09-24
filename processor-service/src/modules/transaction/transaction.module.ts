import { Module } from '@nestjs/common'
import { TransactionService } from './transaction.service'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TypeOrmModule } from '@nestjs/typeorm'

@Module({
  imports: [TypeOrmModule.forFeature([SafenetTransactionEntity])],
  providers: [TransactionService],
  controllers: [],
  exports: [TransactionService]
})
export class TransactionModule {}
