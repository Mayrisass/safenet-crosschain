import { Module } from '@nestjs/common'
import { LoggerModule } from 'nestjs-pino'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ConfigSchema } from './libs/config/config.schema'
import { SafenetModule } from './modules/safenet/safenet.module'
import { PersistenceModule } from './modules/persistence/persistence.module'
import { EthereumModule } from './libs/ethereum/ethereum.module'
import { SafeModule } from './libs/safe/safe.module'
import { ScheduleModule } from '@nestjs/schedule'

@Module({
  imports: [
    // Technical modules
    LoggerModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV !== 'test' ? '.env' : '.env.test',
      validate: (env) => ConfigSchema.parse(env),
      validationOptions: {
        abortEarly: true
      },
      expandVariables: true
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        ...(configService.get('DB_TYPE') === 'sqlite'
          ? {
              type: 'sqlite',
              database: configService.get('DB_PATH')
            }
          : {
              type: 'postgres',
              host: configService.get('DB_HOST'),
              port: +configService.get('DB_PORT'),
              username: configService.get('DB_USERNAME'),
              password: configService.get('DB_PASSWORD'),
              database: configService.get('DB_NAME')
            }),
        entities: [__dirname + '/**/*.entity{.ts,.js}'],
        synchronize: true,
        logging: configService.get('DB_LOGGING')
      })
    }),
    ScheduleModule.forRoot(),

    // Business modules
    EthereumModule,
    SafeModule,
    SafenetModule,
    PersistenceModule
  ]
})
export class AppModule {}
