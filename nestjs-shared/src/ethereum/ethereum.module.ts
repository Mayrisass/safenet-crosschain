import { DynamicModule, Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { EthereumERC20Service } from './ethereum.erc20.service'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { EthereumEventListenerService, EventListenerOptions } from './ethereum.eventslistener.service'
import { EthereumService } from './ethereum.service'

export interface EthereumModuleOptions {
  // Map of chainId to RPC endpoint
  rpcEndpoints: Record<number, string>
  // Map of chainId to event listener options
  eventsListenerOptions: Record<number, EventListenerOptions>
}

@Module({})
export class EthereumModule {
  static forRootAsync(options: {
    useFactory: (...args: any[]) => Promise<EthereumModuleOptions> | EthereumModuleOptions
    imports?: any[]
    inject?: any[]
  }): DynamicModule {
    return {
      module: EthereumModule,
      global: true,
      imports: [...(options.imports ?? []), TypeOrmModule.forFeature([EventsListenerEntity])],
      providers: [
        {
          provide: 'ETHEREUM_MODULE_OPTIONS',
          useFactory: options.useFactory,
          inject: options.inject || []
        },
        EthereumService,
        EthereumERC20Service,
        EthereumEventListenerService
      ],
      exports: [EthereumService, EthereumERC20Service, EthereumEventListenerService]
    }
  }
}
