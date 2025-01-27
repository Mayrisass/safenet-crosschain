import { Module } from '@nestjs/common'
import { ConfigModule, ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { EventsListenerEntity } from '@safe-global/safenet-nestjs-shared'

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('db.postgresql.host'),
        port: +configService.get('db.postgresql.port'),
        username: configService.get('db.postgresql.username'),
        password: configService.get('db.postgresql.password'),
        database: configService.get('db.postgresql.database'),
        entities: [__dirname + '/../../**/*.entity{.ts,.js}', EventsListenerEntity],
        synchronize: false, // use migration instead
        migrationsRun: true,
        migrations: [__dirname + '/./migrations/*{.ts,.js}'],
        logging: configService.get('db.logging'),
        ssl: configService.get('db.postgresql.ssl.enabled')
          ? {
              // rejectUnauthorized (default: true): determines whether the client verifies the server's SSL/TLS certificate during the connection.
              rejectUnauthorized: configService.get('db.postgresql.ssl.rejectUnauthorized')
            }
          : false
      })
    })
  ]
})
export class DbModule {}
