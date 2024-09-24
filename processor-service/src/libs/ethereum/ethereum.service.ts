import { Injectable, Logger } from '@nestjs/common'
import { createPublicClient, http, PublicClient } from 'viem'
import { RPC_ENDPOINTS, SUPPORTED_CHAINS } from '../config/config.static'

@Injectable()
export class EthereumService {
  private logger: Logger = new Logger(EthereumService.name)
  private readonly publicClients: { [chainId: number]: PublicClient } = {}

  constructor() {
    Object.values(SUPPORTED_CHAINS).forEach((chainId) => {
      this.publicClients[chainId] = createPublicClient({
        transport: http(RPC_ENDPOINTS[chainId])
      })
    })
  }

  getClient(chainId: number): PublicClient {
    return this.publicClients[chainId]
  }
}
