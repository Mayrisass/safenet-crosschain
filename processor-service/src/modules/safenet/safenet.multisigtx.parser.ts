import { EnrichedOrder, OrderBookApi } from '@cowprotocol/cow-sdk'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { Address, Hash, Hex } from 'viem'
import { ExecTransactionDTO, execTransactionDTOSchema, FundsRequested } from './dto/exectransaction.dto'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { CHAINS, CONTRACT_ADDRESS_BOOK } from '../../libs/config/config.static'
import { SafenetService } from './safenet.service'
import { NoFundsAvailableOnSourceChainsError } from './safenet.error'
import { SafeService } from '../../libs/safe/safe.service'

@Injectable()
export class SafenetMultisigTxParser {
  private readonly logger: Logger = new Logger(SafenetMultisigTxParser.name)

  constructor(
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(SafenetService)
    private readonly safenetService: SafenetService,
    @Inject(SafeService)
    private readonly safeService: SafeService
  ) {}

  /**
   * Get a CowSwap Order
   * @param chainId Chain ID
   * @param orderId CowSwap Order ID
   * @returns CowSwap Order
   */
  private async getCowSwapOrder(chainId: number, orderId: Hex): Promise<EnrichedOrder> {
    const orderBookApi = new OrderBookApi({
      chainId
    })
    return orderBookApi.getOrder(orderId)
  }

  /**
   * Try to extract the token and amount to front-fund from the decoded transaction
   * Support:
   * - ERC20 transfer
   * - CowSwap order
   * @param chainId Chain ID
   * @param to Target address
   * @param dataDecoded Txs-Service decoded transaction
   * @returns {token, amount} or undefined
   */
  private async extractFundsRequestedFromTx(
    chainId: number,
    to: Address,
    dataDecoded?: any
  ): Promise<FundsRequested | undefined> {
    if (dataDecoded) {
      // CowSwap GPv2Settlement
      //https://docs.cow.fi/cow-protocol/reference/contracts/core#deployments
      if (to === CONTRACT_ADDRESS_BOOK[CHAINS.SEPOLIA]['CowSwapGPv2Settlement']) {
        const orderId = dataDecoded['parameters'].find((param) => param.name === 'orderUid').value
        const order = await this.getCowSwapOrder(chainId, orderId)
        const { symbol } = await this.ethereumERC20Service.getToken({ chainId, token: order.sellToken })
        const amount = BigInt(order.sellAmount)
        return {
          token: symbol,
          amount
        }
      }

      // Extract value from a ERC20.transfer()
      if (dataDecoded['method'] === 'transfer') {
        const { symbol } = await this.ethereumERC20Service.getToken({ chainId, token: to })
        const amount = BigInt(dataDecoded['parameters'][1].value)
        return {
          token: symbol,
          amount
        }
      }

      //  Multisend
      if (dataDecoded['method'] === 'multiSend') {
        for (const tx of dataDecoded.parameters[0].valueDecoded) {
          // recursive call
          const result = await this.extractFundsRequestedFromTx(chainId, tx.to, tx.dataDecoded)
          if (result) {
            return result
          }
        }
      }
    }
  }

  /**
   * Find the source chain for a given funds requested
   * and adjust the funds requested if necessary
   * @param safe Safe address
   * @param destChainId Destination chain ID
   * @param fundsRequested Funds requested
   * @returns Source chain ID and funds requested
   * @throws NoFundsAvailableOnSourceChainsError
   */
  async findSourceForFundRequested(
    safe: Address,
    destChainId: number,
    fundsRequested: FundsRequested | undefined
  ): Promise<{ sourceChainId: number; fundsRequested?: FundsRequested }> {
    if (!fundsRequested) {
      return {
        sourceChainId: destChainId,
        fundsRequested: undefined
      }
    }

    // Grab the token balance on all chains
    const balances = await this.safenetService.getTokenBalanceBreakdown(destChainId, safe, fundsRequested.token)

    // Determine if the destination has already enough funds to cover the request
    if (balances.breakdown[destChainId] >= fundsRequested.amount) {
      // No need to source funds from another chain
      return {
        sourceChainId: destChainId,
        fundsRequested: undefined
      }
    } else {
      // Adjust the funds requested to account for the funds already available on the destination chain
      fundsRequested.amount -= balances.breakdown[destChainId]
    }

    // Find the source chain with enough funds
    for (const [chainId, balance] of Object.entries(balances.breakdown)) {
      if (balance >= fundsRequested.amount) {
        return {
          sourceChainId: Number(chainId),
          fundsRequested
        }
      }
    }

    // If no source chain is found, throw an error
    throw new NoFundsAvailableOnSourceChainsError(safe)
  }

  /**
   * Parse a Transaction-Service `tx` and convert it into ExecTransactionDTO
   * @param {srcChainId, destChainId, tx}
   * @returns ExecTransactionDTO
   */
  async parse({
    safe,
    destChainId,
    tx
  }: {
    safe: Address
    destChainId: number
    tx: any //TODO: Type SafeMultisigTransactionResponse isn't compatible with all TransactionService responses unfortunately (especially pending ones)
  }): Promise<ExecTransactionDTO> {
    // Extract the funds requested from the transaction
    const fundsRequested = await this.extractFundsRequestedFromTx(destChainId, tx.to, tx.dataDecoded)

    // Find the source chain with enough funds
    const { sourceChainId, fundsRequested: fundsRequestedAdjusted } = await this.findSourceForFundRequested(
      safe,
      destChainId,
      fundsRequested
    )

    // Build the ExecTransactionDTO
    const execTransactionData: ExecTransactionDTO = {
      safe,
      srcChainId: sourceChainId,
      destChainId,
      safeTxHash: tx.safeTxHash as Hash,
      to: tx.to as Address,
      value: BigInt(tx.value),
      data: tx.data as Hex,
      operation: tx.operation === 0 ? '0' : '1',
      safeTxGas: BigInt(tx.safeTxGas),
      baseGas: BigInt(tx.baseGas),
      gasPrice: BigInt(tx.gasPrice),
      gasToken: tx.gasToken as Address,
      refundReceiver: tx.refundReceiver as Address,
      signatures: SafeService.encodeSafeSignatureBytesFromConfirmations(tx.confirmations || []),
      fundsRequested: fundsRequestedAdjusted,
      dataDecoded: tx.dataDecoded
    }

    return execTransactionDTOSchema.parse(execTransactionData)
  }
}
