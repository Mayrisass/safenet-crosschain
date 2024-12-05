import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'

import { load } from '../config/config.loader'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [load('.env.test.yaml')]
    })
  ]
})
export class TestConfigModule {}
