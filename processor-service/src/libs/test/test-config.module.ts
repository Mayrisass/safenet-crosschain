import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { load as loadConfig } from '@safe-global/safenet-nestjs-shared'

import { ConfigSchema } from '../config/config.schema'
// Keep the import here to fix "JSON.stringify() doesn't know how to serialize a BigInt"
// The patch is applied as long as test config module is imported
import '../utils'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [loadConfig('.env.test.yaml', ConfigSchema)]
    })
  ]
})
export class TestConfigModule {}
