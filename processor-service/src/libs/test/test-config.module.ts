import { Module } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { load as loadConfig } from '@safe-global/safenet-nestjs-shared'
// Keep the import here to fix "JSON.stringify() doesn't know how to serialize a BigInt"
// The patch is applied as long as test config module is imported
import '@safe-global/safenet-nestjs-shared/dist/utils/bigint-to-string'

import { ConfigSchema } from '../config/config.schema'

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [loadConfig('.env.test.yaml', ConfigSchema)]
    })
  ]
})
export class TestConfigModule {}
