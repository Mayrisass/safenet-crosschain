import { Module } from '@nestjs/common'
import { LoggerModule } from 'nestjs-pino'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { SafenetModule } from './modules/safenet/safenet.module'
import { PersistenceModule } from './modules/persistence/persistence.module'
import { EthereumModule } from './libs/ethereum/ethereum.module'
import { SafeModule } from './libs/safe/safe.module'
import { ScheduleModule } from '@nestjs/schedule'
import { JSONRPCModule } from './modules/json-rpc/json-rpc.module'
import { load } from './libs/config/config.loader'
import { StatusModule } from './modules/status/status.module'

@Module({
  imports: [
    // Technical modules
    LoggerModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      load: [load(process.env.NODE_ENV !== 'test' ? '.env.yaml' : '.env.test.yaml')]
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        ...(configService.get('db.type') === 'sqlite'
          ? {
              type: 'sqlite',
              database: configService.get('db.sqlite.path')
            }
          : {
              type: 'postgres',
              host: configService.get('db.postgresql.host'),
              port: +configService.get('db.postgresql.port'),
              username: configService.get('db.postgresql.username'),
              password: configService.get('db.postgresql.password'),
              database: configService.get('db.postgresql.name')
            }),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: false, // use migration instead
        migrationsRun: true,
        migrations: [__dirname + '/libs/db/migrations/*{.ts,.js}'],
        logging: configService.get('db.logging')
      })
    }),
    ScheduleModule.forRoot(),

    // Business modules
    StatusModule,
    EthereumModule,
    SafeModule,
    SafenetModule,
    PersistenceModule,
    JSONRPCModule
  ]
})
export class AppModule {}
