import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Address, getAddress, Hex, Log, parseAbiItem, slice } from 'viem'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { AccountPersistence } from '../persistence/account.persistence'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { SafenetAccountDTO } from './dto/safenet-account.dto'

@Injectable()
export class AccountService implements OnModuleInit {
  private readonly logger = new Logger(AccountService.name)

  private readonly chainIds: Array<number>
  private readonly guards: Record<number, Address>
  private readonly guarantees: Array<string>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService,
    @Inject(AccountPersistence)
    private readonly accountPersistence: AccountPersistence
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.guards = configService.getOrThrow<Record<number, Address>>('guards')
    this.guarantees = configService.getOrThrow<Array<string>>('guarantees')
  }

  async onModuleInit() {
    // Start listening to events
    for (const chainId of this.chainIds) {
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'changed-guard',
        chainId,
        onEventCallback: this.onChangedGuard.bind(this),
        eventDefinition: {
          events: [
            parseAbiItem('event ChangedGuard(address indexed guard)'), // v1.4.1+
            parseAbiItem('event ChangedGuard(address guard)') // before v1.4.1
          ]
        }
      })
    }
  }

  /**
   * Handle the ChangedGuard event
   * Triggered by Ethereum EventsListener
   * @param chainId Chain ID
   * @param event Log Event
   */
  async onChangedGuard(chainId: number, event: Log): Promise<void> {
    const safeAddress = getAddress(event.address)

    // Extract the address of the guard
    let guard: Address
    if (event.data === '0x') {
      // v1.4.1+ - field `guard` indexed
      guard = getAddress(slice(event.topics[1] as Hex, 12)) // bytes32 to Address (20 bytes)
    } else {
      // before v1.4.1 - field `guard` non indexed
      guard = getAddress(slice(event.data, 12)) // bytes32 to Address (20 bytes)
    }

    if (guard === this.guards[chainId]) {
      // Note: default to all available guarantees
      await this.registerSafe({ safeAddress, chainId, guarantees: this.guarantees })
    } else {
      await this.unregisterSafe({ safeAddress, chainId })
    }
  }

  /**
   * Register a Safenet-enabled Safe in the processor DB.
   * @param request {safeAddress: Address, chainId: number, guarantees: string[]}
   */
  async registerSafe({
    safeAddress,
    chainId,
    guarantees
  }: {
    safeAddress: Address
    chainId: number
    guarantees: string[]
  }): Promise<void> {
    this.logger.log({ msg: 'Register Safenet account', safeAddress, chainId })

    // Find account
    const account = await this.accountPersistence.getAccountByHandle(safeAddress)

    // Create account if not exist
    if (!account) {
      await this.accountPersistence.createAccount(safeAddress, guarantees, [
        { chainId, address: safeAddress, guard: this.guards[chainId] }
      ])
      return
    }

    // Add safe to account if not already added
    const safe = account.safes.find((s) => s.chainId === chainId && s.address === safeAddress)
    if (!safe) {
      await this.accountPersistence.addSafeToAccount(account.handle, {
        chainId,
        address: safeAddress,
        guard: this.guards[chainId]
      })
      return
    }

    // Activate safe if previously unregistered
    if (!safe.active) {
      await this.accountPersistence.activateSafe(chainId, safeAddress)
      return
    }
  }

  /**
   * Unregister a Safenet-enabled Safe from the processor DB.
   * @param request {safeAddress: Address, chainId: number}
   */
  async unregisterSafe({ safeAddress, chainId }: { safeAddress: Address; chainId: number }): Promise<void> {
    this.logger.log({ msg: 'Unregister Safenet account', safeAddress, chainId })

    // Find account
    const account = await this.accountPersistence.getAccountByHandle(safeAddress)

    if (!account) {
      // skip if the safe was not registered before
      return
    }

    // Deactivate safe
    const safe = account.safes.find((s) => s.chainId === chainId && s.address === safeAddress)
    if (safe && safe.active) {
      await this.accountPersistence.deactivateSafe(chainId, safeAddress)
    }
  }

  /**
   * Get Account
   * @param handle string
   * @returns SafenetAccountDTO
   * @throws AccountNotFoundException
   */
  async getAccountByHandle(handle: string): Promise<SafenetAccountDTO> {
    const account = await this.accountPersistence.getAccountByHandle(handle)
    if (!account) {
      throw new AccountNotFoundException(handle)
    }

    return {
      handle,
      guarantees: account.guarantees.map(({ guarantee }) => guarantee),
      safes: account.safes
        .filter(({ active }) => active)
        .map(({ chainId, address, guard }) => ({ chainId, address, guard }))
    }
  }
}
