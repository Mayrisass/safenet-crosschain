import { Module } from '@nestjs/common'
import { StatusController } from './status.controller'
import { StatusService } from './status.service'
import { JSONRPCModule } from '../json-rpc/json-rpc.module'

@Module({
  imports: [JSONRPCModule],
  providers: [StatusService],
  controllers: [StatusController],
  exports: []
})
export class StatusModule {}
