import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumERC20Service } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'

import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { BalanceDTO, TokenBalanceBreakdownDTO } from './dto/balance.dto'

@Injectable()
export class BalanceService {
  private readonly logger = new Logger(BalanceService.name)

  private readonly tokens: Record<string, Record<number, string>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(AccountService)
    private readonly accountService: AccountService,
    @Inject(AllowanceService)
    private readonly allowanceService: AllowanceService,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence
  ) {
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  /**
   * Get Safenet balance for a given Safenet Safe
   * @param accountHandle Handle of the Safenet account
   * @returns BalanceDTO
   */
  async getBalance(accountHandle: Address): Promise<BalanceDTO> {
    const response: BalanceDTO = {}
    for (const token of Object.keys(this.tokens)) {
      const { availableBalance } = await this.getTokenBalanceBreakdown(accountHandle, token)
      response[token] = availableBalance
    }

    return response
  }

  async getTokenBalanceBreakdown(accountHandle: Address, token: string): Promise<TokenBalanceBreakdownDTO> {
    // Retrieve all safenet-enabled safes registered for the given address
    const { safes } = await this.accountService.getAccountByHandle(accountHandle)

    // Fetch balances, pending settlements and allowances on all Safes of the account
    const balances: {
      chainId: number
      safe: Address
      token: Address
      balance: bigint
      pendingSettlements: bigint
      allowances: bigint
      totalAvailableBalance: bigint
    }[] = []
    for (const { address, chainId } of safes) {
      const tokenAddress = this.tokens[token][chainId]

      // Fetch balance
      const balance = await this.ethereumERC20Service.getBalance({
        chainId,
        token: tokenAddress,
        account: address
      })

      // Fetch pending settlements
      const pendingSettlements = await this.settlementPersistence.getProcessingBySafeAndToken(address, token, chainId)
      const totalPendingSettlements = pendingSettlements.reduce((acc, { amount }) => acc + amount, 0n)

      // Fetch allowances with values
      const allowancesWithValues = await this.allowanceService.loadAllowancesWithValues(chainId, address, tokenAddress)
      const totalAllowanceValue = allowancesWithValues.reduce((acc, { value }) => acc + value, 0n) // warning: can be higher than 2^256 - 1

      // Safenet available balance is the balance minus the pending settlements and the allowances to prevent double spending
      const totalAvailableBalance = balance - totalPendingSettlements - totalAllowanceValue

      balances.push({
        chainId,
        safe: address,
        token: tokenAddress,
        balance,
        pendingSettlements: totalPendingSettlements,
        allowances: totalAllowanceValue,
        totalAvailableBalance: totalAvailableBalance < 0n ? 0n : totalAvailableBalance // Ensure totalAvailableBalance is not negative
      })
    }

    return {
      availableBalance: balances.reduce((acc, { totalAvailableBalance }) => acc + totalAvailableBalance, 0n),
      pendingPayment: balances.reduce((acc, { pendingSettlements }) => acc + pendingSettlements, 0n),
      breakdown: balances.reduce(
        (prev, { totalAvailableBalance, chainId }) => ({ ...prev, [chainId]: totalAvailableBalance }),
        {}
      )
    }
  }
}
