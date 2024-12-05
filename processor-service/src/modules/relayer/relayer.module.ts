import { Module } from '@nestjs/common'

import { SafeModule } from '../../libs/safe/safe.module'
import { RelayerService } from './relayer.service'

@Module({
  imports: [SafeModule],
  providers: [RelayerService],
  controllers: [],
  exports: [RelayerService]
})
export class RelayerModule {}
