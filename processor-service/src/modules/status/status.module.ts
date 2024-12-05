import { Module } from '@nestjs/common'

import { JSONRPCModule } from '../json-rpc/json-rpc.module'
import { StatusController } from './status.controller'
import { StatusService } from './status.service'

@Module({
  imports: [JSONRPCModule],
  providers: [StatusService],
  controllers: [StatusController],
  exports: []
})
export class StatusModule {}
