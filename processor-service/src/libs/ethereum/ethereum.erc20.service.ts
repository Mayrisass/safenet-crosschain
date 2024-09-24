import { Inject, Injectable, Logger } from '@nestjs/common'
import { Address, encodeFunctionData, erc20Abi, Hex } from 'viem'
import { EthereumService } from './ethereum.service'

export type Token = Readonly<{
  address: Address
  name: string
  symbol: string
  decimals: number
}>

@Injectable()
export class EthereumERC20Service {
  private logger: Logger = new Logger(EthereumERC20Service.name)

  constructor(
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService
  ) {}

  async getToken({ chainId, token }: { chainId: number; token: Address }): Promise<Token> {
    const client = this.ethereumService.getClient(chainId)
    // TODO: This could be cached or stored in config.static.ts instead of pulling the info everytime
    const [name, symbol, decimals] = await Promise.all([
      client.readContract({
        address: token,
        abi: erc20Abi,
        functionName: 'name'
      }),
      client.readContract({
        address: token,
        abi: erc20Abi,
        functionName: 'symbol'
      }),
      client.readContract({
        address: token,
        abi: erc20Abi,
        functionName: 'decimals'
      })
    ])

    return {
      address: token,
      name,
      symbol,
      decimals
    }
  }

  async getBalance({
    chainId,
    token,
    account
  }: {
    chainId: number
    token: Address
    account: Address
  }): Promise<bigint> {
    const client = this.ethereumService.getClient(chainId)
    const balance = await client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: 'balanceOf',
      args: [account]
    })

    return balance
  }

  async getAllowance({
    chainId,
    token,
    owner,
    spender
  }: {
    chainId: number
    token: Address
    owner: Address
    spender: Address
  }): Promise<bigint> {
    const client = this.ethereumService.getClient(chainId)
    const balance = await client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [owner, spender]
    })

    return balance
  }

  static encodeERC20Transfer({ recipient, amount }: { recipient: Address; amount: bigint }): Hex {
    return encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [recipient, amount]
    })
  }
}
