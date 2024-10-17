import { EnrichedOrder, OrderBookApi } from '@cowprotocol/cow-sdk'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { Token } from 'src/libs/types'
import { Address, concat, Hash, Hex } from 'viem'
import { ExecTransactionDTO, execTransactionDTOSchema } from './dto/exectransaction.dto'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { CHAINS, CONTRACT_ADDRESS_BOOK } from '../../libs/config/config.static'

@Injectable()
export class SafenetMultisigTxParser {
  private readonly logger: Logger = new Logger(SafenetMultisigTxParser.name)

  constructor(
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service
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
  ): Promise<{ token: Token; amount: bigint } | undefined> {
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
        const amount = dataDecoded['parameters'][1].value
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
   * Parse a Transaction-Service `tx` and convert it into ExecTransactionDTO
   * @param {srcChainId, destChainId, tx}
   * @returns ExecTransactionDTO
   */
  async parse({
    srcChainId,
    destChainId,
    tx
  }: {
    srcChainId: number
    destChainId: number
    tx: any //TODO: Type SafeMultisigTransactionResponse isn't compatible with all TransactionService responses unfortunately (especially pending ones)
  }): Promise<ExecTransactionDTO> {
    const fundRequested = await this.extractFundsRequestedFromTx(destChainId, tx.to, tx.dataDecoded)

    const execTransactionData: ExecTransactionDTO = {
      safe: tx.safe,
      srcChainId,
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
      signatures: (tx.confirmations || []).reduce(
        (acc: Hex, confirmation) => concat([acc, confirmation.signature as Hex]),
        '0x'
      ),
      fundsReqToken: fundRequested?.token || 'USDC',
      // TODO: We should deduct the amount already available on the destination chain
      fundsReqAmount: fundRequested?.amount || 0n,
      dataDecoded: tx.dataDecoded
    }

    return execTransactionDTOSchema.parse(execTransactionData)
  }
}
