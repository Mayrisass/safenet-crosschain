import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Address, getAddress, Hex, Log, parseAbiItem, slice } from 'viem'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { SafeNotFoundException } from '../persistence/persistence.error'
import { SafePersistence } from '../persistence/safe.persistence'
import { SafenetSafeDTO } from './dto/safenet-safe.dto'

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
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence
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
    const safe = getAddress(event.address)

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
      await this.registerSafe({ safe, chainId, guarantees: this.guarantees })
    } else {
      await this.unregisterSafe({ safe, chainId })
    }
  }

  /**
   * Register a Safenet-enabled Safe in the processor DB.
   * @param request {safe: Address, chainId: number, guarantees: string[]}
   */
  async registerSafe({
    safe,
    chainId,
    guarantees
  }: {
    safe: Address
    chainId: number
    guarantees: string[]
  }): Promise<void> {
    this.logger.log({ msg: 'Register Safenet account', safe, chainId })

    // Check if the safe is already registered and active
    const account = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe)
    if (account && account.active) {
      this.logger.warn({ msg: 'Safe already registered and active', safe, chainId })
      return
    }

    // Activate the account if it exists and was unregistered previously
    if (account && !account.active) {
      await this.safePersistence.activate(chainId, safe)
    }

    // Register the account if brand new
    const guard = this.guards[chainId]
    await this.safePersistence.store(chainId, safe, guard, guarantees)
  }

  /**
   * Unregister a Safenet-enabled Safe from the processor DB.
   * @param request {safe: Address, chainId: number}
   */
  async unregisterSafe({ safe, chainId }: { safe: Address; chainId: number }): Promise<void> {
    this.logger.log({ msg: 'Unregister Safenet account', safe, chainId })
    // Check if the safe is registered and active
    const account = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe)
    if (!account || !account.active) {
      // skip if the safe was not registered before
      return
    }

    if (account.active) {
      await this.safePersistence.deactivate(chainId, safe)
    }
  }

  /**
   * Find a Safenet-enabled Safe from the processor DB.
   * @param chainId Chain ID
   * @param safe Address of the Safe
   * @returns SafenetSafeDTO
   * @throws SafeNotFoundException
   */
  async getSafe(chainId: number, safe: Address): Promise<SafenetSafeDTO> {
    const account = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe, { active: true })
    if (!account) {
      throw new SafeNotFoundException(safe)
    }

    return {
      safe,
      chainId,
      guard: account.guard,
      guarantees: account.guarantees.map(({ guarantee }) => guarantee)
    }
  }
}
