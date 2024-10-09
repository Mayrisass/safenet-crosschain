import { Inject, Injectable, Logger } from '@nestjs/common'
import { createPublicClient, http, PublicClient } from 'viem'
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

  getClient(chainId: number): PublicClient {
    return this.publicClients[chainId]
  }
}
