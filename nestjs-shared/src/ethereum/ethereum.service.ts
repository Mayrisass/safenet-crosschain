import { Inject, Injectable, Logger } from '@nestjs/common'
import {
  Abi,
  AbiEvent,
  Address,
  Block,
  BlockTag,
  ContractFunctionArgs,
  ContractFunctionName,
  createPublicClient,
  Hash,
  Hex,
  http,
  Log,
  MaybeAbiEventName,
  MaybeExtractEventArgsFromAbi,
  MulticallContracts,
  MulticallReturnType,
  Narrow,
  PublicClient,
  ReadContractReturnType,
  TransactionReceipt
} from 'viem'

import { Maybe } from '../types/common'
import { EthereumModuleOptions } from './ethereum.module'

// https://www.multicall3.com
const MULTICALL_ADDRESS = '0xcA11bde05977b3631167028862bE2a173976CA11'

export type EventDefinition<
  TAbiEvent extends Maybe<AbiEvent> = undefined,
  TAbi extends Maybe<Abi> = TAbiEvent extends AbiEvent ? [TAbiEvent] : undefined,
  _TEventName extends Maybe<string> = TAbiEvent extends AbiEvent ? TAbiEvent['name'] : undefined
> = {
  address?: Address | Address[] | undefined
} & (
  | {
      event: TAbiEvent
      events?: undefined
      args?: MaybeExtractEventArgsFromAbi<TAbi, MaybeAbiEventName<TAbiEvent>>
    }
  | {
      event?: undefined
      events: TAbiEvent[]
      args?: undefined
    }
  | {
      event?: undefined
      events?: undefined
      args?: undefined
    }
)

export type Event<
  TAbi extends Maybe<Abi> = undefined,
  TEventName extends Maybe<string> = undefined,
  TAbiEvent extends Maybe<AbiEvent> = undefined
> = Log<bigint, number, false, TAbiEvent, true, TAbi, TEventName> & {
  block: Block
  chainId: number
}

@Injectable()
export class EthereumService {
  private logger: Logger = new Logger(EthereumService.name)
  private readonly publicClients: Record<number, PublicClient> = {}

  constructor(
    @Inject('ETHEREUM_MODULE_OPTIONS')
    readonly options: EthereumModuleOptions
  ) {
    Object.entries(options.rpcEndpoints).forEach(([chainId, endpoint]) => {
      this.publicClients[chainId] = createPublicClient({
        transport: http(endpoint)
      })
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
   * Get the native token balance of an address
   * @param chainId - The chain ID
   * @param address - The address
   * @returns The native token balance in wei
   */
  async getNativeBalance(chainId: number, address: Address): Promise<bigint> {
    return this.getClient(chainId).getBalance({ address })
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
   * Get a block
   * Note: Consider using Redis to cache the block for a chainId/blockNumber
   * @param chainId - The chain ID
   * @param blockNumber - The block number, if none is provided the latest block will be fetched
   * @returns The block
   */
  async getBlock(chainId: number, blockNumber?: bigint): Promise<Block> {
    return this.getClient(chainId).getBlock({ blockNumber })
  }

  /**
   * Get the transaction receipt for a transaction hash
   * @param chainId - The chain ID
   * @param txHash - The transaction hash
   * @returns The transaction receipt
   */
  async getTransactionReceipt(chainId: number, txHash: Hash): Promise<TransactionReceipt> {
    return this.getClient(chainId).getTransactionReceipt({ hash: txHash })
  }

  /**
   * Get the logs for a block range and event options
   * @param chainId - The chain ID
   * @param blockRange - fromBlock and toBlock
   * @param eventOptions - The options including the event, address, args
   * @returns The logs found in the block range
   */
  async getLogs<
    TAbi extends Maybe<Abi> = undefined,
    TEventName extends Maybe<string> = undefined,
    TAbiEvent extends Maybe<AbiEvent> = undefined
  >(
    chainId: number,
    { fromBlock = 0n, toBlock = 'latest' }: { fromBlock: bigint | BlockTag; toBlock: bigint | BlockTag },
    { address, event, events, args }: EventDefinition<TAbiEvent, TAbi, TEventName>
  ): Promise<Event<TAbi, TEventName, TAbiEvent>[]> {
    const client = this.getClient(chainId)
    let logs
    if (events) {
      logs = await client.getLogs({ address, events, fromBlock, toBlock, args: undefined })
    }
    if (event) {
      logs = await client.getLogs({ address, event, fromBlock, toBlock, args })
    }
    return logs as Event<TAbi, TEventName, TAbiEvent>[]
  }

  /**
   * Get the storage proof (root hash) for an account
   * @param chainId - The chain ID
   * @param address - The address
   * @param blockNumber - The block number of the ChangedGuard event
   * @returns The storage proof
   */
  async getStorageProof(chainId: number, address: Address, blockNumber?: bigint | null): Promise<Hash> {
    const client = this.getClient(chainId)
    const nonNullBlockNumber = blockNumber || (await this.getBlockNumber(chainId))
    const storageProof = await client.getProof({
      address,
      storageKeys: [],
      blockNumber: nonNullBlockNumber
    })
    return storageProof.storageHash
  }

  /**
   * Call a read-only contract function
   * @param chainId - The chain ID
   * @param address - The address
   * @param abi - The ABI
   * @param method - The method name
   * @param args - The arguments
   * @returns The result of the contract function
   */
  async readContract<
    TAbi extends Abi | readonly unknown[],
    TFunctionName extends ContractFunctionName<TAbi, 'pure' | 'view'>,
    TArgs extends ContractFunctionArgs<TAbi, 'pure' | 'view', TFunctionName>
  >({
    chainId,
    address,
    abi,
    method,
    args
  }: {
    chainId: number
    address: Address
    abi: TAbi
    method: TFunctionName
    args?: TArgs
  }): Promise<ReadContractReturnType<TAbi, TFunctionName, TArgs>> {
    const client = this.getClient(chainId)
    return client.readContract({ address, abi, functionName: method, args })
  }

  /**
   * Call multiple read-only contract functions in one call
   * Leverages https://www.multicall3.com
   * @param chainId - The chain ID
   * @param calls - The calls to make
   * @param calls.abi - The ABI
   * @param calls.address - The address
   * @param calls.functionName - The function name
   * @param calls.args - The arguments
   * @param allowFailure - Whether to allow failure (default: false)
   * @param batchSize - The batch size (default: 100)
   * @returns The results of the contract function calls
   */
  async readContractMultiCall<const TCalls extends readonly unknown[], TAllowFailure extends boolean = false>(
    chainId: number,
    calls: MulticallContracts<Narrow<TCalls>>,
    allowFailure = false,
    batchSize = 100
  ): Promise<MulticallReturnType<TCalls, TAllowFailure>> {
    const client = this.getClient(chainId)

    // Viem integrates MultiCall3 natively (https://viem.sh/docs/contract/multicall.html)
    const results = await client.multicall({
      multicallAddress: MULTICALL_ADDRESS,
      contracts: calls,
      allowFailure,
      batchSize
    })
    return results
  }
}
