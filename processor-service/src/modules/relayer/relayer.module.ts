import { Module } from '@nestjs/common'
import { SafeModule, EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { RelayerService } from './relayer.service'

@Module({
  imports: [SafeModule, EthereumModule],
  providers: [RelayerService],
  controllers: [],
  exports: [RelayerService]
})
export class RelayerModule {}
