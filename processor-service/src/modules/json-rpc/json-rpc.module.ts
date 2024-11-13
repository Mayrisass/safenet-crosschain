import { Module } from '@nestjs/common'
import { JSONRPCController } from './json-rpc.controller'
import { JSONRPCService } from './json-rpc.service'
import { SafenetModule } from '../safenet/safenet.module'

@Module({
  imports: [SafenetModule],
  providers: [JSONRPCService],
  controllers: [JSONRPCController],
  exports: [JSONRPCService]
})
export class JSONRPCModule {}
