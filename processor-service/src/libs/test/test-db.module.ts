import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { TypeOrmModule } from '@nestjs/typeorm'
import { TestConfigModule } from './test-config.module'

// The primary reason for keeping this a separate module is to clearly separate
// test database configuration from production database configuration.
// This also makes it easier to replace the test database configuration with a
// different one if needed.
// Also, it contains some dangerous options like `dropSchema` and `synchronize`
// which should not be used in production. This way, it's clear that these options
// are only used in tests.
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [TestConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('db.postgresql.host'),
        port: +configService.get('db.postgresql.port'),
        username: configService.get('db.postgresql.username'),
        password: configService.get('db.postgresql.password'),
        database: configService.get('db.postgresql.database'),
        entities: [__dirname + '/../../**/*.entity{.ts,.js}'],
        migrations: [__dirname + '/../db/migrations/*{.ts,.js}'],
        migrationsRun: true,
        autoLoadEntities: true,
        synchronize: false, // We use migrations so they're also indirectly tested
        dropSchema: true, // We want to start with a clean database
        logging: configService.get('db.logging')
      })
    })
  ]
})
export class TestDbModule {}
