import { Inject, Injectable, Logger } from '@nestjs/common'
import { createPublicClient, Hex, http, PublicClient } from 'viem'
import { CHAINS } from '../config/config.static'
import { ConfigService } from '@nestjs/config'

@Injectable()
export class EthereumService {
  private logger: Logger = new Logger(EthereumService.name)
  private readonly publicClients: Record<number, PublicClient> = {}

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService
  ) {
    Object.values(CHAINS).forEach((chainId) => {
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
  async getCode(chainId: number, address: string): Promise<Hex | undefined> {
    return this.getClient(chainId).getCode({ address })
  }
}
