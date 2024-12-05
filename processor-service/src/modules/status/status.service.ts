import { Injectable } from '@nestjs/common'
import { Inject } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { DataSource } from 'typeorm'
import { Address } from 'viem'

import { JSONRPCService } from '../json-rpc/json-rpc.service'
import { ConfigDTO } from './dto/about.dto'
import { ConnectionStatus } from './dto/health.dto'

@Injectable()
export class StatusService {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(DataSource)
    private readonly dataSource: DataSource,
    @Inject(JSONRPCService)
    private readonly jsonRpcService: JSONRPCService
  ) {}

  /**
   * Get the configuration of the service
   * @returns The configuration
   */
  getConfig(): ConfigDTO {
    return {
      chains: this.configService.getOrThrow<number[]>('chains'),
      guards: this.configService.getOrThrow<Record<number, Address>>('guards'),
      tokens: this.configService.getOrThrow<Record<string, Record<number, Address>>>('tokens'),
      processors: this.configService.getOrThrow<Record<number, Address>>('processors.safes'),
      guarantees: this.configService.getOrThrow<Array<string>>('guarantees')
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
    const result: [number, ConnectionStatus][] = await Promise.all(
      this.configService.getOrThrow<number[]>('chains').map(async (chainId) => {
        try {
          await this.jsonRpcService.forward(chainId, {
            method: 'eth_blockNumber',
            params: [],
            id: 1,
            jsonrpc: '2.0'
          })
          return [chainId, { status: 'UP' }]
        } catch (error) {
          return [chainId, { status: 'DOWN', error: (error as Error).message }]
        }
      })
    )

    return result.reduce(
      (acc, [chainId, result]) => ({
        ...acc,
        [chainId.toString()]: result
      }),
      {}
    )
  }
}
