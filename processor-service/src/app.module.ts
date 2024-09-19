import { Module } from '@nestjs/common'
import { LoggerModule } from 'nestjs-pino'
import { SampleModule } from './modules/_sample/sample.module'
import { ConfigModule } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { ConfigSchema } from './libs/config/config.schema'

@Module({
  imports: [
    // Technical modules
    LoggerModule.forRoot(),
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
      validate: (env) => ConfigSchema.parse(env),
      validationOptions: {
        abortEarly: true
      },
      expandVariables: true
    }),
    TypeOrmModule.forRoot({
      type: 'sqlite',
      database: '.data/sqlite.db', // Config
      entities: [__dirname + '/**/*.entity{.ts,.js}'],
      synchronize: true
    }),

    // Business modules
    SampleModule
  ]
})
export class AppModule {}
