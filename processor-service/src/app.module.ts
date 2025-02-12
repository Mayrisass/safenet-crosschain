import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import {
  QueueModule,
  EthereumModule,
  load as loadConfig,
  SafeModule,
  EventListenerOptions,
  RelayerModule
} from '@safe-global/safenet-nestjs-shared'
import { LoggerModule } from 'nestjs-pino'
import pino from 'pino'
import { Hex } from 'viem'

import { ConfigSchema } from './libs/config/config.schema'
import { DbModule } from './libs/db/db.module'
import { AccountModule } from './modules/account/account.module'
import { AllowanceModule } from './modules/allowance/allowance.module'
import { BalanceModule } from './modules/balance/balance.module'
import { ChallengeModule } from './modules/challenge/challenge.module'
import { JSONRPCModule } from './modules/json-rpc/json-rpc.module'
import { PersistenceModule } from './modules/persistence/persistence.module'
import { SettlementModule } from './modules/settlement/settlement.module'
import { StatusModule } from './modules/status/status.module'
import { TransactionModule } from './modules/transaction/transaction.module'
import { WebhooksModule } from './modules/webhooks/webhooks.module'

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
    QueueModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        redisHost: configService.getOrThrow<string>('redis.host'),
        redisPort: configService.getOrThrow<number>('redis.port')
      }),
      inject: [ConfigService]
    }),
    RelayerModule.forRootAsync({
      useFactory: (configService: ConfigService) => ({
        privateKey: configService.getOrThrow<Hex>('relayer.signing_key')
      }),
      inject: [ConfigService],
      imports: [SafeModule, EthereumModule]
    }),
    SafeModule,

    // Business modules
    StatusModule,
    AccountModule,
    AllowanceModule,
    BalanceModule,
    ChallengeModule,
    PersistenceModule,
    JSONRPCModule,
    TransactionModule,
    SettlementModule,
    WebhooksModule
  ]
})
export class AppModule {}
