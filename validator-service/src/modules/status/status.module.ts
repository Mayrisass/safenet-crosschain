import { Module } from '@nestjs/common'
import { EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { StatusController } from './status.controller'
import { StatusService } from './status.service'

@Module({
  imports: [EthereumModule],
  providers: [StatusService],
  controllers: [StatusController],
  exports: []
})
export class StatusModule {}
