import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { SafeService } from './safe.service'
import { SafeTransactionService } from './safe.transaction.service'

// Potential improvement suggestion from @gjeanmart:
// For shared modules, if we don't want both services to rely on the same config structure we can try to implement something similar to NestJS official module where we could instantiate a dynamic module on each service (processor and validator) via

//     MySharedModule.forRootAsync({
//       imports: [ConfigModule],
//       inject: [ConfigService],
//       useFactory: (configService: ConfigService) => ({
//         someConfig: configService.someConfig
//       })
//     })
// Example: https://dev.to/tkssharma/creating-dynamic-modules-in-nest-js-part-1-2n0d
@Module({
  imports: [ConfigModule],
  providers: [SafeService, SafeTransactionService],
  controllers: [],
  exports: [SafeService, SafeTransactionService]
})
export class SafeModule {}
