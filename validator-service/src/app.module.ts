import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import {
  EthereumModule,
  EventListenerOptions,
  load as loadConfig,
  RelayerModule,
  SafeModule
} from '@safe-global/safenet-nestjs-shared'
import { LoggerModule } from 'nestjs-pino'
import pino from 'pino'
import { Hex } from 'viem'

import { ConfigSchema } from './libs/config/config.schema'
import { DbModule } from './libs/db/db.module'
import { AttestationModule } from './modules/attestation/attestation.module'
import { PersistenceModule } from './modules/persistence/persistence.module'
import { SettlementModule } from './modules/settlement/settlement.module'
import { StatusModule } from './modules/status/status.module'

@Module({
  imports: [
    // Technical modules
    ConfigModule.forRoot({
      isGlobal: true,
      load: [loadConfig(process.env.NODE_ENV !== 'test' ? '.env.yaml' : '.env.test.yaml', ConfigSchema)]
    }),
    LoggerModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        pinoHttp: {
          level: configService.getOrThrow<string>('log_level'),
          formatters: {
            level: (label) => ({ level: label.toUpperCase() }),
            bindings: (bindings) => {
              const { hostname: _h, pid: _p, ...rest } = bindings // remove unneeded fields
              return rest
            }
          },
          timestamp: pino.stdTimeFunctions.isoTime // Add timestamp in ISO format
        }
      }),
      inject: [ConfigService]
    }),
    DbModule,
    ScheduleModule.forRoot(),
    EthereumModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        rpcEndpoints: configService.getOrThrow<Record<number, string>>('rpc_endpoints'),
        eventsListenerOptions: configService.getOrThrow<Record<number, EventListenerOptions>>('events_listener')
      }),
      inject: [ConfigService]
    }),
    RelayerModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        privateKey: configService.getOrThrow<Hex>('validator.private_key')
      }),
      inject: [ConfigService],
      imports: [SafeModule, EthereumModule]
    }),
    SafeModule,

    // Business modules
    StatusModule,
    PersistenceModule,
    AttestationModule,
    SettlementModule
  ]
})
export class AppModule {}
