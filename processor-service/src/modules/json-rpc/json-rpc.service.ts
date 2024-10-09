import { Inject, Injectable, Logger } from '@nestjs/common'
import {
  Address,
  DecodeFunctionDataReturnType,
  encodeAbiParameters,
  erc20Abi,
  getAddress,
  Hex,
  numberToHex
} from 'viem'
import { MultiCallAbi } from './abis/multicall.abi'
import { SafenetService } from '../safenet/safenet.service'
import { NetworkNotSupportedError } from './json-rpc.error'
import { decode, parseEthCall } from './json-rpc.utils'
import { JSONRPCRequest } from './dto/json-rpc.request.dto'
import { JSONRPCResponse } from './dto/json-rpc.response.dto'
import fetch from 'node-fetch'
import { ConfigService } from '@nestjs/config'
import { Token } from '../../libs/types'
import { CHAINS, CONTRACT_ADDRESS_BOOK } from '../../libs/config/config.static'

@Injectable()
export class JSONRPCService {
  private logger: Logger = new Logger(JSONRPCService.name)
  private readonly supportedEthCallOverrides = {}

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(SafenetService)
    private readonly safenetService: SafenetService
  ) {
    this.overrideBalanceOf = this.overrideBalanceOf.bind(this)
    this.overrideTryAggregate = this.overrideTryAggregate.bind(this)

    const tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')

    // List of Chains/Contracts/Function to override a JSON-RPC call by a `onCall` method
    this.supportedEthCallOverrides = {
      [CHAINS.SEPOLIA]: {
        // USDC
        [tokens.USDC[CHAINS.SEPOLIA]]: {
          abi: erc20Abi,
          functions: ['balanceOf'],
          override: (chainId, decoded) => this.overrideBalanceOf(chainId, decoded, 'USDC')
        },
        // DAI
        [tokens.DAI[CHAINS.SEPOLIA]]: {
          abi: erc20Abi,
          functions: ['balanceOf'],
          override: (chainId, decoded) => this.overrideBalanceOf(chainId, decoded, 'DAI')
        },
        //MultiCall3
        [CONTRACT_ADDRESS_BOOK[CHAINS.SEPOLIA]['MultisCall3']]: {
          abi: MultiCallAbi,
          functions: ['tryAggregate'],
          override: this.overrideTryAggregate
        }
      },
      [CHAINS.BASE_SEPOLIA]: {
        // USDC
        [tokens.USDC[CHAINS.BASE_SEPOLIA]]: {
          abi: erc20Abi,
          functions: ['balanceOf'],
          override: (chainId, decoded) => this.overrideBalanceOf(chainId, decoded, 'USDC')
        },
        // DAI
        [tokens.DAI[CHAINS.BASE_SEPOLIA]]: {
          abi: erc20Abi,
          functions: ['balanceOf'],
          override: (chainId, decoded) => this.overrideBalanceOf(chainId, decoded, 'DAI')
        }
      }
    }
  }

  /**
   * Specific function to handle a `MultiCall.tryAggregate` call
   * and recursively trigger `onCall` for each sub-calls
   * @param chainId ChainID
   * @param decoded eth_call decoded
   * @returns result in hex
   */
  private async overrideTryAggregate(
    chainId: number,
    decoded: DecodeFunctionDataReturnType<typeof MultiCallAbi>
  ): Promise<Hex | undefined> {
    try {
      // for each sub-calls
      const results = await Promise.all(
        (decoded.args[1] as any[]).map(({ target, callData }) =>
          this.onRequest(chainId, {
            id: 1,
            jsonrpc: '2.0',
            method: 'eth_call',
            params: [{ to: target, data: callData }, 'latest']
          })
        )
      )

      // Encode all results into a single one
      const data = encodeAbiParameters(MultiCallAbi.find((f) => f.name === 'tryAggregate')!.outputs, [
        results.map(({ result }) => ({ success: true, returnData: result }))
      ])

      return data
    } catch (e) {
      this.logger.error(`Error in overrideTryAggregate`, e)
      return
    }
  }

  /**
   * Specific function to handle a `ERC20.balanceOf` call
   * and override the token balance (on origin chain) by the Safenet balance
   * @param chainId ChainID
   * @param decoded eth_call decoded
   * @param token token symbol to pickup from the Safenet aggregated balance
   * @returns result in hex
   */
  private async overrideBalanceOf(
    chainId: number,
    decoded: DecodeFunctionDataReturnType<typeof erc20Abi>,
    token: Token
  ): Promise<Hex | undefined> {
    try {
      const account = getAddress(decoded.args[0]!) // TODO: might want to check if the address is a safenet-enabled safe
      const balance = await this.safenetService.getBalance(chainId, account)
      return numberToHex(balance[token]!, { size: 32 })
    } catch (e) {
      this.logger.error(`Error in overrideBalanceOf`, e)
      return
    }
  }

  /**
   * Forward a JSON-RPC call
   * @param chainId Chain ID
   * @param request JSONRPCRequest
   * @returns JSONRPCResponse
   */
  async forward(chainId: number, { id, jsonrpc, method, params }: JSONRPCRequest): Promise<JSONRPCResponse> {
    const endpoint = this.configService.get<string>(`rpc_endpoints.${chainId}`)
    if (!endpoint) {
      throw new NetworkNotSupportedError(chainId)
    }

    // this is not clear why open-rpc/client-js does not work with nock
    // const transport = new HTTPTransport(endpoint, /*{ fetcher: fetch }*/)
    // const client = new Client(new RequestManager([transport]))
    // const result = await client.request({ method, params })

    // use node-fetch instead
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: 0,
        jsonrpc: '2.0',
        method,
        params
      })
    })
    const { result } = await response.json()

    return {
      id,
      jsonrpc,
      result
    }
  }

  /**
   * on JSON-RPC request, check if the call needs to be forwarded or overriden
   * @param chainId Chain ID
   * @param request JSONRPCRequest
   * @returns JSONRPCResponse
   */
  async onRequest(chainId: number, request: JSONRPCRequest): Promise<JSONRPCResponse> {
    if (request.method === 'eth_call') {
      const ethCallData = parseEthCall(request.params)
      const supportedEthCallOverride = this.supportedEthCallOverrides[chainId][ethCallData.to]
      if (supportedEthCallOverride) {
        const decodedArgs = decode(supportedEthCallOverride.abi, ethCallData.data)
        if (supportedEthCallOverride.functions.includes(decodedArgs.functionName)) {
          const result = await supportedEthCallOverride.override(chainId, decodedArgs)
          if (result) {
            return {
              id: request.id,
              jsonrpc: request.jsonrpc,
              result: result as any
            }
          }
        }
      }
    }
    return this.forward(chainId, request)
  }
}
