import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Address } from 'viem'

import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafePersistence } from '../persistence/safe.persistence'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { BalanceDTO, TokenBalanceBreakdownDTO } from './dto/balance.dto'

@Injectable()
export class BalanceService {
  private readonly logger = new Logger(BalanceService.name)

  private readonly tokens: Record<string, Record<number, string>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence
  ) {
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  /**
   * Get Safenet balance for a given Safenet Safe
   * @param safe Address of the Safe
   * @returns BalanceDTO
   */
  async getBalance(safe: Address): Promise<BalanceDTO> {
    const response: BalanceDTO = {}
    for (const token of Object.keys(this.tokens)) {
      const { availableBalance } = await this.getTokenBalanceBreakdown(safe, token)
      response[token] = availableBalance
    }

    return response
  }

  async getTokenBalanceBreakdown(safe: Address, token: string): Promise<TokenBalanceBreakdownDTO> {
    // Retrieve all safenet-enabled safes registered for the given address
    const safes = await this.safePersistence.getByAddress(safe)

    // Fetch balances on all chains
    const balanceRequests = safes.map(async ({ chainId }) => {
      const balance = await this.ethereumERC20Service.getBalance({
        chainId,
        token: this.tokens[token][chainId] as Address,
        account: safe
      })
      return { balance, chainId }
    })

    const balances = await Promise.all(balanceRequests)

    // Fetch processing payment/settlement
    const pendingPayment = await this.settlementPersistence
      .getProcessingBySafeAndToken(safe, token)
      .then((processingSettlements) => processingSettlements.reduce((prev, curr) => prev + curr.amount, 0n))

    // Available Safenet balance corresponds to
    // + your balance on all chains (amount that could be pre-fund by the processor)
    // - the amount pre-funded by the processor and not settled yet
    const availableBalance =
      // Balance on all chains
      balances.reduce((acc, { balance }) => acc + balance, 0n) -
      // minus pending payment
      pendingPayment

    return {
      availableBalance,
      pendingPayment,
      breakdown: balances.reduce((prev, { balance, chainId }) => ({ ...prev, [chainId]: balance }), {})
    }
  }
}
