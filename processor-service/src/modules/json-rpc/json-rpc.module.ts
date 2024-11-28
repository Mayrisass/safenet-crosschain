import { Module } from '@nestjs/common'
import { JSONRPCController } from './json-rpc.controller'
import { JSONRPCService } from './json-rpc.service'
import { BalanceModule } from '../balance/balance.module'

@Module({
  imports: [BalanceModule],
  providers: [JSONRPCService],
  controllers: [JSONRPCController],
  exports: [JSONRPCService]
})
export class JSONRPCModule {}
