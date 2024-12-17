import { Module } from '@nestjs/common'
import { SafeModule } from '@safe-global/safenet-nestjs-shared'

import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { RelayerService } from './relayer.service'

@Module({
  imports: [SafeModule, EthereumModule],
  providers: [RelayerService],
  controllers: [],
  exports: [RelayerService]
})
export class RelayerModule {}
