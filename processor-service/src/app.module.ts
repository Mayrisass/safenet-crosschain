import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { ScheduleModule } from '@nestjs/schedule'
import { load as loadConfig, SafeModule } from '@safe-global/safenet-nestjs-shared'
import { LoggerModule } from 'nestjs-pino'

import { ConfigSchema } from './libs/config/config.schema'
import { DbModule } from './libs/db/db.module'
import { EthereumModule } from './libs/ethereum/ethereum.module'
import { QueueModule } from './libs/queue/queue.module'
import { AccountModule } from './modules/account/account.module'
import { BalanceModule } from './modules/balance/balance.module'
import { JSONRPCModule } from './modules/json-rpc/json-rpc.module'
import { PersistenceModule } from './modules/persistence/persistence.module'
import { RelayerModule } from './modules/relayer/relayer.module'
import { SettlementModule } from './modules/settlement/settlement.module'
import { StatusModule } from './modules/status/status.module'
import { TransactionModule } from './modules/transaction/transaction.module'
import { WebhooksModule } from './modules/webhooks/webhooks.module'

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
    QueueModule,
    SafeModule,
    RelayerModule,
    AccountModule,
    BalanceModule,
    PersistenceModule,
    JSONRPCModule,
    TransactionModule,
    SettlementModule,
    WebhooksModule
  ]
})
export class AppModule {}
