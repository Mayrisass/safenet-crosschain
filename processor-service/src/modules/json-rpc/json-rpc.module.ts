import { Module } from '@nestjs/common'

import { BalanceModule } from '../balance/balance.module'
import { JSONRPCController } from './json-rpc.controller'
import { JSONRPCService } from './json-rpc.service'

@Module({
  imports: [BalanceModule],
  providers: [JSONRPCService],
  controllers: [JSONRPCController],
  exports: [JSONRPCService]
})
export class JSONRPCModule {}
