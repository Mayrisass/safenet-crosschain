import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumERC20Service } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'

import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { BalanceDTO, TokenBalanceBreakdownDTO, TokenBalanceDTO } from './dto/balance.dto'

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
   * @returns BalanceDTO { [token: string]: TokenBalanceDTO }
   */
  async getUserBalance(accountHandle: Address): Promise<BalanceDTO> {
    const response: BalanceDTO = {}
    for (const token of Object.keys(this.tokens)) {
      response[token] = await this.getUserBalanceByToken(accountHandle, token)
    }

    return response
  }

  /**
   * Get Safenet balance for a given Safenet Safe and token
   * @param accountHandle Handle of the Safenet account
   * @param token Token symbol
   * @returns TokenBalanceDTO { total: bigint, breakdown: { [chainId: number]: { address: string, total: bigint } } }
   */
  async getUserBalanceByToken(accountHandle: Address, token: string): Promise<TokenBalanceDTO> {
    // Retrieve all safenet-enabled safes registered for the given address
    const { safes } = await this.accountService.getAccountByHandle(accountHandle)

    // Fetch balances, pending settlements and allowances on all Safes of the account
    const balances: Record<number, TokenBalanceBreakdownDTO> = {}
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

      balances[chainId] = {
        address: tokenAddress,
        balance,
        pendingSettlements: totalPendingSettlements,
        allowances: totalAllowanceValue,
        total: totalAvailableBalance < 0n ? 0n : totalAvailableBalance // Ensure totalAvailableBalance is not negative
      }
    }

    return {
      total: Object.values(balances).reduce((acc, { total }) => acc + total, 0n),
      breakdown: balances
    }
  }
}
