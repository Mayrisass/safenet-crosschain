import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import { load as loadConfig, SafeModule } from '@safe-global/safenet-nestjs-shared'
import { LoggerModule } from 'nestjs-pino'

import { ConfigSchema } from './libs/config/config.schema'
import { DbModule } from './libs/db/db.module'
import { EthereumModule } from './libs/ethereum/ethereum.module'
import { StatusModule } from './modules/status/status.module'

@Module({
  imports: [
    // Technical modules
    LoggerModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [loadConfig(process.env.NODE_ENV !== 'test' ? '.env.yaml' : '.env.test.yaml', ConfigSchema)]
    }),
    DbModule,
    ScheduleModule.forRoot(),

    // Business modules
    StatusModule,
    EthereumModule,
    SafeModule
  ]
})
export class AppModule {}
