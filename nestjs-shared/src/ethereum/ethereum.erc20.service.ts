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
  private readonly cache = new Map<string, Token>()

  constructor(
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService
  ) {}

  async getToken({ chainId, token: tokenAddress }: { chainId: number; token: Address }): Promise<Token> {
    const cacheKey = `${chainId}_${tokenAddress}`
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey) as Token
    }

    const client = this.ethereumService.getClient(chainId)
    const [name, symbol, decimals] = await Promise.all([
      client.readContract({
        address: tokenAddress,
        abi: erc20Abi,
        functionName: 'name'
      }),
      client.readContract({
        address: tokenAddress,
        abi: erc20Abi,
        functionName: 'symbol'
      }),
      client.readContract({
        address: tokenAddress,
        abi: erc20Abi,
        functionName: 'decimals'
      })
    ])

    const token = {
      address: tokenAddress,
      name,
      symbol,
      decimals
    }

    this.cache.set(cacheKey, token)

    return token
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
    const allowance = await client.readContract({
      address: token,
      abi: erc20Abi,
      functionName: 'allowance',
      args: [owner, spender]
    })

    return allowance
  }

  static encodeERC20Transfer({ recipient, amount }: { recipient: Address; amount: bigint }): Hex {
    return encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transfer',
      args: [recipient, amount]
    })
  }

  static encodeERC20TransferFrom({
    sender,
    recipient,
    amount
  }: {
    sender: Address
    recipient: Address
    amount: bigint
  }): Hex {
    return encodeFunctionData({
      abi: erc20Abi,
      functionName: 'transferFrom',
      args: [sender, recipient, amount]
    })
  }
}
