import { DynamicModule, Module } from '@nestjs/common'
import { z } from 'zod'

import { EthereumService } from '../ethereum/ethereum.service'
import { SafeService } from '../safe/safe.service'
import { zc } from '../validation'
import { RelayerService } from './relayer.service'
import { RelayerServiceEOA } from './relayer.service.eoa'
import { RelayerServiceGelato } from './relayer.service.gelato'

/**
 * The different modes of the relayer
 */
export enum RELAYER_MODE {
  EOA = 'eoa',
  GELATO = 'gelato'
}

/**
 * The options for the relayer in EOA mode
 */
export const RelayerModuleOptionsEOASchema = z.object({
  mode: z.literal(RELAYER_MODE.EOA),
  private_key: zc.hex()
})
export type RelayerModuleOptionsEOA = z.infer<typeof RelayerModuleOptionsEOASchema>

/**
 * The options for the relayer in Gelato mode
 */
export const RelayerModuleOptionsGelatoSchema = z.object({
  mode: z.literal(RELAYER_MODE.GELATO),
  gelato_api_key: z.string()
})
export type RelayerModuleOptionsGelato = z.infer<typeof RelayerModuleOptionsGelatoSchema>

/**
 * The options for the relayer
 */
export const RelayerModuleOptionsSchema = z.union([RelayerModuleOptionsEOASchema, RelayerModuleOptionsGelatoSchema])
export type RelayerModuleOptions = z.infer<typeof RelayerModuleOptionsSchema>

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
        {
          provide: RelayerService,
          useFactory: (config: RelayerModuleOptions, safeService: SafeService, ethereumService: EthereumService) => {
            if (config.mode === RELAYER_MODE.EOA) {
              return new RelayerServiceEOA(config as RelayerModuleOptionsEOA, ethereumService, safeService)
            }
            if (config.mode === RELAYER_MODE.GELATO) {
              return new RelayerServiceGelato(config as RelayerModuleOptionsGelato, safeService)
            }
          },
          inject: ['RELAYER_MODULE_OPTIONS', SafeService, EthereumService]
        }
      ],
      exports: [RelayerService]
    }
  }
}
