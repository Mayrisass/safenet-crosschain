import { Module } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { QueueModule } from '@safe-global/safenet-nestjs-shared'

import { TestConfigModule } from './test-config.module'

@Module({
  imports: [
    QueueModule.forTestAsync({
      imports: [TestConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => ({
        redisHost: configService.getOrThrow('redis.host'),
        redisPort: configService.getOrThrow('redis.port')
      })
    })
  ]
})
export class TestQueueModule {}
