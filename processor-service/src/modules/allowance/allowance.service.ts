import { forwardRef, Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumERC20Service, EthereumService, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import { isEqual, uniqWith } from 'lodash'
import { Address, erc20Abi, Hash } from 'viem'

import { AccountService } from '../account/account.service'
import { AllowancePersistence } from '../persistence/allowance.persistence'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { AllowanceEvent } from './allowance.events-listener'
import { AllowanceDTO, AllowanceWithValuesDTO } from './dto/allowance.dto'

@Injectable()
export class AllowanceService {
  private readonly logger = new Logger(AllowanceService.name)
  private readonly tokens: Record<string, Record<number, Address>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(forwardRef(() => AccountService))
    private readonly accountService: AccountService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(AllowancePersistence)
    private readonly allowancePersistence: AllowancePersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  /**
   * Handle an allowance event
   * @param allowance The allowance event information
   */
  async handleAllowance({ chainId, safe, spender, token }: AllowanceDTO): Promise<void> {
    try {
      // Check if the owner is a Safenet account
      const account = await this.accountService.getAccountByHandle(safe)

      // Check if the owner has a Safenet account on the same chain as the event
      if (!account.safes.some((s) => s.chainId === chainId && s.address === safe)) {
        // Safe not found, skip
        return
      }

      // Save the allowance spender
      await this.saveAllowanceSpender([
        {
          chainId,
          safe,
          token,
          spender
        }
      ])
    } catch (error) {
      if (error instanceof AccountNotFoundException) {
        // Account not found, skip
        return
      }
      throw error
    }
  }

  /**
   * Save a list of allowance's spenders
   * @param allowances List of allowances
   */
  async saveAllowanceSpender(allowances: AllowanceDTO[]): Promise<void> {
    await this.allowancePersistence.saveAllowances(allowances)
  }

  /**
   * Get all allowance's spenders for a given safe and token
   * @param chainId Chain ID
   * @param safe Safe address
   * @param token Token address
   * @returns List of allowances
   */
  async getAllowanceSpendersByChainIdAndSafeAndToken(
    chainId: number,
    safe: Address,
    token: Address
  ): Promise<AllowanceDTO[]> {
    return this.allowancePersistence.loadAllowances(chainId, safe, token)
  }

  /**
   * Load all existing allowance's spenders for all supported tokens
   * This method retrieves all allowance's spenders that could have been issued from the safe creation to the current block
   * @param safe Safe Address
   * @param chainId Chain ID
   * @returns List of allowances
   */
  async loadPastAllowancesSpenders(safe: Address, chainId: number): Promise<AllowanceDTO[]> {
    // Load Creation Info for the Safe
    const { transactionHash } = await this.safeTransactionService.getSafeCreation(chainId, safe)

    // Get the block number for the Safe creation transaction hash
    const { blockNumber: safeCreationBlockNumber } = await this.ethereumService.getTransactionReceipt(
      chainId,
      transactionHash as Hash
    )

    // Load all existing allowance's for all supported tokens
    const allowances = await Promise.all(
      Object.values(this.tokens).map(async (tokens) => {
        const tokenAddress = tokens[chainId]

        // Load all existing `Approval` events for this chainId, token and owner (=safeAddress)
        // Note: if the block window is too large, this might fail!
        //       we should paginate using `config.events_listener.<chainId>.maxBlocksToProcess`
        const logs = await this.ethereumService.getLogs<typeof erc20Abi, 'Approval', typeof AllowanceEvent>(
          chainId,
          { fromBlock: safeCreationBlockNumber, toBlock: 'latest' },
          {
            address: tokenAddress,
            event: AllowanceEvent,
            args: { owner: safe }
          }
        )

        // Create a list of allowances per chainId, safe, token and spender
        return logs.map(({ args }) => ({ chainId, safe, token: tokenAddress, spender: args.spender }))
      })
    )

    return uniqWith(allowances.flat(), isEqual)
  }

  /**
   * Fetch all allowances for a given safe and token
   * This method retrieves all allowance's spenders tracked by the processor and fetches the current value of all allowances
   * @param chainId Chain ID
   * @param safe Safe address
   * @param token Token address
   * @returns List of allowances
   */
  async loadAllowancesWithValues(chainId: number, safe: Address, token: Address): Promise<AllowanceWithValuesDTO[]> {
    // Load all allowances for the given safe and token
    const allowances = await this.allowancePersistence.loadAllowances(chainId, safe, token)
    if (allowances.length === 0) {
      return []
    }

    // Fetch the current value of all allowances (batch)
    const values = await this.ethereumService.readContractMultiCall(
      chainId,
      allowances.map(({ spender }) => ({
        abi: erc20Abi,
        address: token,
        functionName: 'allowance',
        args: [safe, spender]
      }))
    )

    return allowances.map(({ spender }, index) => ({
      chainId,
      safe,
      token,
      spender,
      value: values[index] as bigint
    }))
  }
}
