import { Module } from '@nestjs/common'
import { SafeService } from './safe.service'

@Module({
  imports: [],
  providers: [SafeService],
  controllers: [],
  exports: [SafeService]
})
export class SafeModule {}
