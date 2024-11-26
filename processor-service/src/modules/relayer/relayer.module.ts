import { Module } from '@nestjs/common'
import { RelayerService } from './relayer.service'
import { SafeModule } from '../../libs/safe/safe.module'

@Module({
  imports: [SafeModule],
  providers: [RelayerService],
  controllers: [],
  exports: [RelayerService]
})
export class RelayerModule {}
