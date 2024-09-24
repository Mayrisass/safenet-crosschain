import { Module } from '@nestjs/common'
import { SafenetService } from './safenet.service'
import { SafenetController } from './safenet.controller'
import { TransactionModule } from '../transaction/transaction.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { SafeModule } from '../../libs/safe/safe.module'

@Module({
  imports: [TransactionModule, EthereumModule, SafeModule],
  providers: [SafenetService],
  controllers: [SafenetController],
  exports: []
})
export class SafenetModule {}
