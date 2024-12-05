import { Module } from '@nestjs/common'

import { SafeService } from './safe.service'
import { SafeTransactionService } from './safe.transaction.service'

@Module({
  imports: [],
  providers: [SafeService, SafeTransactionService],
  controllers: [],
  exports: [SafeService, SafeTransactionService]
})
export class SafeModule {}
