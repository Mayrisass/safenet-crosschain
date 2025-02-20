import { EnrichedOrder, OrderBookApi } from '@cowprotocol/cow-sdk'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Debit, Spend, EthereumERC20Service } from '@safe-global/safenet-nestjs-shared'
import { Address, Hex } from 'viem'

import { CONTRACT_ADDRESS_BOOK } from '../../libs/config/config.static'
import { BalanceService } from '../balance/balance.service'
import { FundsSourceNotFoundError } from './transaction.error'

export const FEE_BENEFICIARY = '0xB281b463877454e56838CA36E1F755D28E2F369E'

@Injectable()
export class TransactionMultisigTxParser {
  private readonly logger: Logger = new Logger(TransactionMultisigTxParser.name)

  private readonly tokens: Record<string, Record<number, Address>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(BalanceService)
    private readonly balanceService: BalanceService
  ) {
    this.tokens = this.configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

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

  private isSupportedToken(chainId: number, symbol: string, tokenAddress: Address): boolean {
    return this.tokens[symbol]?.[chainId] === tokenAddress
  }

  /**
   * Try to extract the token and amount to front-fund from the decoded transaction
   * Support:
   * - ERC20 transfer (single or multisend)
   * - CowSwap order
   * @param chainId Chain ID
   * @param to Target address
   * @param dataDecoded Txs-Service decoded transaction
   * @returns Spends {token, amount}[]
   */
  private async extractFundsRequestedFromTx(chainId: number, to: Address, dataDecoded?: any): Promise<Spend[]> {
    const result: { [token: string]: bigint } = {}
    if (dataDecoded) {
      // CowSwap GPv2Settlement
      //https://docs.cow.fi/cow-protocol/reference/contracts/core#deployments
      if (CONTRACT_ADDRESS_BOOK[chainId] && to === CONTRACT_ADDRESS_BOOK[chainId]['CowSwapGPv2Settlement']) {
        const orderId = dataDecoded['parameters'].find((param) => param.name === 'orderUid').value
        const order = await this.getCowSwapOrder(chainId, orderId)
        const { symbol } = await this.ethereumERC20Service.getToken({ chainId, token: order.sellToken as Address })

        if (this.isSupportedToken(chainId, symbol, order.sellToken as Address)) {
          result[symbol] = BigInt(order.sellAmount)
        }
      }

      // Extract value from a ERC20.transfer()
      if (dataDecoded['method'] === 'transfer') {
        const { symbol } = await this.ethereumERC20Service.getToken({ chainId, token: to })
        if (this.isSupportedToken(chainId, symbol, to)) {
          result[symbol] = BigInt(dataDecoded['parameters'][1].value)
        }
      }

      //  Multisend
      if (dataDecoded['method'] === 'multiSend') {
        for (const tx of dataDecoded.parameters[0].valueDecoded) {
          // recursive call
          const res = await this.extractFundsRequestedFromTx(chainId, tx.to, tx.dataDecoded)
          res.forEach(({ token, amount }) => {
            result[token] = (result[token] ?? 0n) + amount
          })
        }
      }
    }
    return Object.entries(result)
      .filter(([_, amount]) => amount > 0n)
      .map(([token, amount]) => ({ token, amount }))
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
    const spends = await this.extractFundsRequestedFromTx(chainId, tx.to, tx.dataDecoded)
    if (spends.length === 0) {
      return { debits: [], spends }
    }

    // If there are funds requested, find the source for them
    const debits: Debit[] = []
    for (const spend of spends) {
      const debit = await this.findSourcesForFundsRequested(safe, spend)
      debits.push(...debit)
    }

    // Note: We currently only support one spend per transaction
    return { debits, spends }
  }
}
