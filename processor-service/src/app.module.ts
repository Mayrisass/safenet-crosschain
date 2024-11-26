import { Module } from '@nestjs/common'
import { LoggerModule } from 'nestjs-pino'
import { ConfigModule } from '@nestjs/config'
import { SafenetModule } from './modules/safenet/safenet.module'
import { PersistenceModule } from './modules/persistence/persistence.module'
import { EthereumModule } from './libs/ethereum/ethereum.module'
import { SafeModule } from './libs/safe/safe.module'
import { ScheduleModule } from '@nestjs/schedule'
import { JSONRPCModule } from './modules/json-rpc/json-rpc.module'
import { load } from './libs/config/config.loader'
import { StatusModule } from './modules/status/status.module'
import { DbModule } from './libs/db/db.module'
import { RelayerModule } from './modules/relayer/relayer.module'

@Module({
  imports: [
    // Technical modules
    LoggerModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [load(process.env.NODE_ENV !== 'test' ? '.env.yaml' : '.env.test.yaml')]
    }),
    DbModule,
    ScheduleModule.forRoot(),

    // Business modules
    StatusModule,
    EthereumModule,
    SafeModule,
    RelayerModule,
    SafenetModule,
    PersistenceModule,
    JSONRPCModule
  ]
})
export class AppModule {}
