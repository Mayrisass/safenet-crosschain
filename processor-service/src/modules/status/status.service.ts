import { Inject, Injectable } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumEventListenerService, EthereumService } from '@safe-global/safenet-nestjs-shared'
import { DataSource } from 'typeorm'
import { Address } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { ConfigDTO } from './dto/about.dto'
import { ConnectionStatus } from './dto/health.dto'

@Injectable()
export class StatusService {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(DataSource)
    private readonly dataSource: DataSource,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {}

  /**
   * Get the configuration of the service
   * @returns The configuration
   */
  getConfig(): ConfigDTO {
    const chains = this.configService.getOrThrow<number[]>('chains')
    const guards = this.configService.getOrThrow<Record<number, SmartContractConfig>>('guards')
    const settlementEngines = this.configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')
    const tokens = this.configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    const processors = this.configService.getOrThrow<Record<number, Address>>('processors.safes')

    const guardAddrs = Object.entries(guards).reduce(
      (acc, [chainId, { address }]) => ({ ...acc, [chainId]: address }),
      {}
    )
    const settlementEngineAddrs = Object.entries(settlementEngines).reduce(
      (acc, [chainId, { address }]) => ({ ...acc, [chainId]: address }),
      {}
    )

    return {
      chains,
      guards: guardAddrs,
      settlementEngines: settlementEngineAddrs,
      tokens,
      processors
    }
  }

  /**
   * Get the status of the database connection
   * @returns The status of the database connection
   */
  async getDatabaseStatus(): Promise<ConnectionStatus> {
    try {
      await this.dataSource.query('SELECT 1')
      return { status: 'UP' }
    } catch (error) {
      return { status: 'DOWN', error: (error as Error).message }
    }
  }

  /**
   * Get the status of the JSON-RPC nodes
   * @returns The status for each JSON-RPC node by chainId
   */
  async getEthereumNodeStatus(): Promise<Record<number, ConnectionStatus>> {
    const results: [number, ConnectionStatus][] = await Promise.all(
      this.configService.getOrThrow<number[]>('chains').map(async (chainId) => {
        try {
          const latestBlock = await this.ethereumService.getBlockNumber(chainId)
          return [chainId, { status: 'UP', info: { latestBlock } }]
        } catch (error) {
          return [chainId, { status: 'DOWN', error: (error as Error).message }]
        }
      })
    )

    return results.reduce(
      (acc, [chainId, result]) => ({
        ...acc,
        [chainId.toString()]: result
      }),
      {}
    )
  }

  async getEventsListenersStatus(): Promise<Array<ConnectionStatus>> {
    const eventsListeners = await this.ethereumEventListenerService.getEventsListeners()
    return eventsListeners.map((eventListener) => ({
      status: 'UP',
      info: {
        chainId: eventListener.chainId,
        jobName: eventListener.jobName,
        lastProcessedBlock: eventListener.lastProcessedBlock
      }
    }))
  }
}
