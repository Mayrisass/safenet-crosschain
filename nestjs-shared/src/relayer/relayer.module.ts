import { DynamicModule, Module } from '@nestjs/common'
import { Hex } from 'viem/_types/types/misc'

import { RelayerService } from './relayer.service'

export interface RelayerModuleOptions {
  privateKey: Hex
}

@Module({})
export class RelayerModule {
  static forRootAsync(options: {
    useFactory: (...args: any[]) => Promise<RelayerModuleOptions> | RelayerModuleOptions
    imports?: any[]
    inject?: any[]
  }): DynamicModule {
    return {
      module: RelayerModule,
      global: true,
      imports: [...(options.imports ?? [])],
      providers: [
        {
          provide: 'RELAYER_MODULE_OPTIONS',
          useFactory: options.useFactory,
          inject: options.inject || []
        },
        RelayerService
      ],
      exports: [RelayerService]
    }
  }
}
