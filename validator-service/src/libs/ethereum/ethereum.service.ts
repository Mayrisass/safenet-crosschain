import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { AbiEvent, Address, BlockTag, createPublicClient, Hex, http, Log, PublicClient } from 'viem'

export type EventDefinition = { address?: Address | Address[] | undefined } & (
  | {
      event?: AbiEvent | undefined
      events?: undefined
      args?: any[] | undefined
    }
  | {
      event?: undefined
      events?: AbiEvent[] | undefined
      args?: undefined
    }
  | {
      event?: undefined
      events?: undefined
      args?: undefined
    }
)
@Injectable()
export class EthereumService {
  private logger: Logger = new Logger(EthereumService.name)
  private readonly publicClients: Record<number, PublicClient> = {}

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService
  ) {
    configService.getOrThrow<number[]>(`chains`).forEach((chainId) => {
      const endpoint = configService.get<string>(`rpc_endpoints.${chainId}`)
      if (endpoint) {
        this.publicClients[chainId] = createPublicClient({
          transport: http(endpoint)
        })
      }
    })
  }

  /**
   * Get the public client for a chain ID
   * @param chainId - The chain ID
   * @returns The public client
   */
  getClient(chainId: number): PublicClient {
    return this.publicClients[chainId]
  }

  /**
   * Get the code of an address
   * @param chainId - The chain ID
   * @param address - The address
   * @returns The code of the address
   */
  async getCode(chainId: number, address: Address): Promise<Hex | undefined> {
    return this.getClient(chainId).getCode({ address })
  }

  /**
   * Get the current block number
   * @param chainId - The chain ID
   * @returns The current block number
   */
  async getBlockNumber(chainId: number): Promise<bigint> {
    return this.getClient(chainId).getBlockNumber()
  }

  /**
   * Get the logs for a block range and event options
   * @param chainId - The chain ID
   * @param blockRange - fromBlock and toBlock
   * @param eventOptions - The options including the event, address, args
   * @returns The logs found in the block range
   */
  async getLogs(
    chainId: number,
    { fromBlock = 0n, toBlock = 'latest' }: { fromBlock: bigint | BlockTag; toBlock: bigint | BlockTag },
    { address, event, events, args }: EventDefinition
  ): Promise<Log[]> {
    const client = this.getClient(chainId)
    let logs
    if (events) {
      logs = await client.getLogs({ address, events, fromBlock, toBlock, args: undefined })
    }
    if (event) {
      logs = await client.getLogs({ address, event, fromBlock, toBlock, args })
    }
    return logs
  }
}
