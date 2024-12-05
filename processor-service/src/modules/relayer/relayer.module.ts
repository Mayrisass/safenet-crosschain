import { Module } from '@nestjs/common'
import { SafeModule } from '@safe-global/safenet-nestjs-shared'

import { RelayerService } from './relayer.service'

@Module({
  imports: [SafeModule],
  providers: [RelayerService],
  controllers: [],
  exports: [RelayerService]
})
export class RelayerModule {}
