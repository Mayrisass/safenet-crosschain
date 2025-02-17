import { Injectable } from '@nestjs/common'
import { Inject } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumService } from '@safe-global/safenet-nestjs-shared'
import { DataSource } from 'typeorm'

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
    private readonly ethereumService: EthereumService
  ) {}

  /**
   * Get the configuration of the service
   * @returns The configuration
   */
  getConfig(): ConfigDTO {
    return {
      chains: this.configService.getOrThrow<number[]>('chains')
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
          await this.ethereumService.getBlockNumber(chainId)
          return [chainId, { status: 'UP' }]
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
}
