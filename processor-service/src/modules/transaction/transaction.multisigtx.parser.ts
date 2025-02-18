import { EnrichedOrder, OrderBookApi } from '@cowprotocol/cow-sdk'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { Debit, Spend, EthereumERC20Service } from '@safe-global/safenet-nestjs-shared'
import { Address, Hex } from 'viem'

import { CONTRACT_ADDRESS_BOOK } from '../../libs/config/config.static'
import { BalanceService } from '../balance/balance.service'
import { FundsSourceNotFoundError } from './transaction.error'

export const FEE_BENEFICIARY = '0xB281b463877454e56838CA36E1F755D28E2F369E'

@Injectable()
export class TransactionMultisigTxParser {
  private readonly logger: Logger = new Logger(TransactionMultisigTxParser.name)

  constructor(
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(BalanceService)
    private readonly balanceService: BalanceService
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
  ): Promise<Spend | undefined> {
    if (dataDecoded) {
      // CowSwap GPv2Settlement
      //https://docs.cow.fi/cow-protocol/reference/contracts/core#deployments
      if (CONTRACT_ADDRESS_BOOK[chainId] && to === CONTRACT_ADDRESS_BOOK[chainId]['CowSwapGPv2Settlement']) {
        const orderId = dataDecoded['parameters'].find((param) => param.name === 'orderUid').value
        const order = await this.getCowSwapOrder(chainId, orderId)
        const { symbol } = await this.ethereumERC20Service.getToken({ chainId, token: order.sellToken as Address })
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
   * Calculate the fee for a given safe and spend
   * Note: This is a placeholder implementation and should be replaced with the actual fee calculation logic
   * @param safe Safe address
   * @param spend Spend
   * @returns Fee beneficiary and amount
   */
  async calculateFee(_safe: Address, _spend: Spend): Promise<{ feeBeneficiary: Address; feeAmount: bigint }> {
    return {
      feeBeneficiary: FEE_BENEFICIARY, // TODO: fetch from SafenetProtocolGuarantee
      feeAmount: BigInt(0)
    }
  }

  /**
   * Find the source chain for a given funds requested
   * and adjust the funds requested if necessary
   * @param safe Safe address
   * @param chainId Destination chain ID
   * @param spend Funds requested
   * @returns Source chain ID and funds requested
   * @throws NoFundsAvailableOnSourceChainsError
   */
  private async findSourcesForFundsRequested(safe: Address, spend: Spend): Promise<Debit[]> {
    // Grab the token balance on all chains
    const balances = await this.balanceService.getUserBalanceByToken(safe, spend.token)

    // Find the source chains with enough funds
    const fundsSources: Debit[] = []
    let outstandingFunds = spend.amount
    if (balances.total < outstandingFunds) {
      throw new FundsSourceNotFoundError(safe)
    }

    // Sort balances breakdown by balance (desc)
    const sortedBalances = Object.entries(balances.breakdown).sort(([, { total: totalA }], [, { total: totalB }]) =>
      totalB > totalA ? 1 : -1
    )

    // Calculate fee
    const { feeBeneficiary, feeAmount } = await this.calculateFee(safe, spend)

    const defaultField = {
      token: spend.token,
      feeBeneficiary,
      feeAmount
    }

    let index = 0
    for (const [chainId, balance] of sortedBalances) {
      if (balance.total >= outstandingFunds) {
        fundsSources.push({
          chainId: Number(chainId),
          amount: outstandingFunds,
          index,
          safe,
          ...defaultField
        })
        outstandingFunds = 0n
        break
      } else {
        fundsSources.push({
          chainId: Number(chainId),
          amount: balance.total,
          index,
          safe,
          ...defaultField
        })
        outstandingFunds -= balance.total
      }
      index++
    }

    if (outstandingFunds > 0n) {
      throw new FundsSourceNotFoundError(safe)
    }

    return fundsSources
  }

  /**
   * Parse a Transaction-Service `tx` and extract the funds requested and the debits (if any)
   * @param request{safe, chainId, tx}
   * @returns {debits: Debit[], spends: Spend[]}
   */
  async parse({
    safe,
    chainId,
    tx
  }: {
    safe: Address
    chainId: number
    tx: any //TODO: Type SafeMultisigTransactionResponse isn't compatible with all TransactionService responses unfortunately (especially pending ones)
  }): Promise<{ debits: Debit[]; spends: Spend[] }> {
    // Extract the funds requested from the transaction
    const spend = await this.extractFundsRequestedFromTx(chainId, tx.to, tx.dataDecoded)
    if (!spend || spend.amount === 0n) {
      return { debits: [], spends: [] }
    }

    // If there are funds requested, find the source for them
    const debits = await this.findSourcesForFundsRequested(safe, spend)

    // Note: We currently only support one spend per transaction
    return { debits, spends: [spend] }
  }
}
