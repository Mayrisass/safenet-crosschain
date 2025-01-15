import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { calculateStorageProof, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import { SmartContractConfig } from 'src/libs/config/config.schema'
import { Address, getAddress, Hex, parseAbi, parseAbiItem, slice } from 'viem'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { EthereumService, Event } from '../../libs/ethereum/ethereum.service'
import { AccountPersistence } from '../persistence/account.persistence'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { GuaranteeAlreadyActiveException, GuaranteeNotFoundException } from '../persistence/persistence.error'
import { StorageProofMismatchError } from './account.error'
import { SafenetAccountDTO } from './dto/safenet-account.dto'

export const GuaranteeEngineAbi = parseAbi([
  'event GuaranteeInstalled(address indexed account, address guarantee)',
  'event GuaranteeUninstalled(address indexed account, address guarantee)',
  'event GuaranteeUnregistered(address guarantee, uint256 unregisteredFrom)'
])

export const DEFAULT_GUARANTEE_DISABLED_AFTER = new Date('2200-01-01')

@Injectable()
export class AccountService implements OnModuleInit {
  private readonly logger = new Logger(AccountService.name)

  private readonly chainIds: Array<number>
  private readonly guards: Record<number, SmartContractConfig>
  private readonly homeChainId: number
  private readonly guaranteeEngineAddress: Address
  private readonly guaranteeEngineStartBlock: bigint

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService,
    @Inject(AccountPersistence)
    private readonly accountPersistence: AccountPersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.guards = configService.getOrThrow<Record<number, SmartContractConfig>>('guards')
    this.homeChainId = configService.getOrThrow<number>('home_chain')
    this.guaranteeEngineAddress = this.configService.getOrThrow<Address>('guarantee_engine.address')
    this.guaranteeEngineStartBlock = this.configService.getOrThrow<bigint>('guarantee_engine.start_block')
  }

  async onModuleInit() {
    // Start listening to events `ChangedGuard` on all supported chains
    for (const chainId of this.chainIds) {
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'changed-guard',
        chainId,
        onEventCallback: this.onChangedGuard.bind(this),
        eventDefinition: {
          events: [
            parseAbiItem('event ChangedGuard(address guard)'), // before v1.4.1
            parseAbiItem('event ChangedGuard(address indexed guard)') // v1.4.1+
          ]
        },
        options: {
          startBlock: this.guards[chainId].start_block
        }
      })
    }

    // start listening to `GuaranteeInstalled` on home chain
    await this.ethereumEventListenerService.registerEventListener({
      jobName: 'guarantee-installed',
      chainId: this.homeChainId,
      onEventCallback: this.onGuaranteeInstalled.bind(this),
      eventDefinition: {
        address: this.guaranteeEngineAddress,
        event: parseAbiItem('event GuaranteeInstalled(address indexed account, address guarantee)')
      },
      options: {
        startBlock: this.guaranteeEngineStartBlock
      }
    })
    // start listening to `GuaranteeUninstalled` on home chain
    await this.ethereumEventListenerService.registerEventListener({
      jobName: 'guarantee-uninstalled',
      chainId: this.homeChainId,
      onEventCallback: this.onGuaranteeUninstalled.bind(this),
      eventDefinition: {
        address: this.guaranteeEngineAddress,
        event: parseAbiItem('event GuaranteeUninstalled(address indexed account, address guarantee)')
      },
      options: {
        startBlock: this.guaranteeEngineStartBlock
      }
    })
    // start listening to `GuaranteeUnregistered` on home chain
    await this.ethereumEventListenerService.registerEventListener({
      jobName: 'guarantee-unregistered',
      chainId: this.homeChainId,
      onEventCallback: this.onGuaranteeUnregistered.bind(this),
      eventDefinition: {
        address: this.guaranteeEngineAddress,
        event: parseAbiItem('event GuaranteeUnregistered(address guarantee, uint256 unregisteredFrom)')
      }
    })
  }

  /**
   * Handle the ChangedGuard event
   * Triggered by Ethereum EventsListener
   * @param event Log Event
   */
  async onChangedGuard(event: Event): Promise<void> {
    const chainId = event.chainId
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

    if (guard === this.guards[chainId].address) {
      // Note: default to all available guarantees
      await this.registerSafe({ safeAddress, chainId, blockNumber: event.block.number })
    } else {
      await this.unregisterSafe({ safeAddress, chainId })
    }
  }

  /**
   * Register a Safenet-enabled Safe in the processor DB.
   * @param request {safeAddress: Address, chainId: number}
   */
  async registerSafe({
    safeAddress,
    chainId,
    blockNumber
  }: {
    safeAddress: Address
    chainId: number
    blockNumber?: bigint | null
  }): Promise<void> {
    this.logger.log({ msg: 'Register Safenet account', safeAddress, chainId })

    // Find account
    const account = await this.accountPersistence.getAccountByHandle(safeAddress)

    // Check Safe validity by comparing storage proofs
    await this.checkAccountStorageProof(chainId, safeAddress, blockNumber)

    // Create account if not exist
    if (!account) {
      await this.accountPersistence.createAccount(safeAddress, [
        { chainId, address: safeAddress, guard: this.guards[chainId].address }
      ])
      return
    }

    // Add safe to account if not already added
    const safe = account.safes.find((s) => s.chainId === chainId && s.address === safeAddress)
    if (!safe) {
      await this.accountPersistence.addSafeToAccount(account.handle, {
        chainId,
        address: safeAddress,
        guard: this.guards[chainId].address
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
   * Handle the GuaranteeInstalled event
   * Triggered by Ethereum EventsListener
   * @param event Log Event
   */
  async onGuaranteeInstalled(event: Event<typeof GuaranteeEngineAbi, 'GuaranteeInstalled'>): Promise<void> {
    const handle = getAddress(event.args.account)
    const guaranteeAddress = getAddress(event.args.guarantee)
    const blockTime = new Date(Number(event.block.timestamp) * 1000)

    // Check if account exists
    const account = await this.getAccountByHandle(handle)

    // Check if guarantee is not already active for an anterior date
    const guarantee = account.guarantees.find(({ guarantee }) => guarantee === guaranteeAddress)
    if (guarantee && guarantee.activeAfter < blockTime) {
      throw new GuaranteeAlreadyActiveException(handle, guaranteeAddress)
    }

    // Add or Update guarantee to account with time window
    await this.accountPersistence.saveGuarantee(handle, guaranteeAddress, {
      activeAfter: blockTime,
      inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER
    })
  }

  /**
   * Handle the GuaranteeUninstalled event
   * Triggered by Ethereum EventsListener
   * @param event Log Event
   */
  async onGuaranteeUninstalled(event: Event<typeof GuaranteeEngineAbi, 'GuaranteeUninstalled'>): Promise<void> {
    const handle = getAddress(event.args.account)
    const guaranteeAddress = getAddress(event.args.guarantee)
    const blockTime = new Date(Number(event.block.timestamp) * 1000)

    // Check if account exists
    const account = await this.getAccountByHandle(handle)

    // Check if guarantee is already installed
    const guarantee = account.guarantees.find(({ guarantee }) => guarantee === guaranteeAddress)
    if (!guarantee) {
      throw new GuaranteeNotFoundException(handle, guaranteeAddress)
    }

    // Inactivate guarantee
    await this.accountPersistence.saveGuarantee(handle, guaranteeAddress, {
      activeAfter: guarantee.activeAfter,
      inactiveAfter: blockTime
    })
  }

  /**
   * Check if the storage proof is correct according to expected values (guard and modules)
   * @param chainId Chain ID
   * @param safeAddress Safe Address
   * @param blockNumber the blockNumber of the ChangedGuard event
   * @throws StorageProofMismatchError
   */
  async checkAccountStorageProof(chainId: number, safeAddress: Address, blockNumber?: bigint | null): Promise<void> {
    const safe = await this.safeTransactionService.loadSafe({
      chainId,
      safeAddress
    })

    // Get current storage proof and expected storage proof
    const [currentStorageProof, expectedStorageProof] = await Promise.all([
      this.ethereumService.getStorageProof(chainId, safeAddress, blockNumber),
      calculateStorageProof({
        // Keep all user-defined values
        ...safe,
        // Safenet-enabled Safes are always guarded by the SafeGuard and SettlementModule only
        guard: this.guards[chainId].address,
        modules: [], // TODO: Add SettlementsModule only when ready
        fallbackHandler: safe.fallbackHandler // TODO: Any fallback handler is allowed for now
      })
    ])

    if (currentStorageProof !== expectedStorageProof) {
      throw new StorageProofMismatchError(chainId, safeAddress, currentStorageProof, expectedStorageProof)
    }
  }

  /**
   * Get Account
   * Handle the GuaranteeUnregistered event
   * Triggered by Ethereum EventsListener
   * @param event Log Event
   */
  async onGuaranteeUnregistered(event: Event<typeof GuaranteeEngineAbi, 'GuaranteeUnregistered'>): Promise<void> {
    const guaranteeAddress = getAddress(event.args.guarantee)
    const unregisteredFrom = new Date(Number(event.args.unregisteredFrom) * 1000)

    // inactivate guarantee for all accounts
    await this.accountPersistence.inactivateGuarantee(guaranteeAddress, unregisteredFrom)
  }

  /**
   * Get Account with active Safes and Guarantees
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
      guarantees: account.guarantees.map(({ guarantee, inactiveAfter, activeAfter }) => ({
        guarantee,
        inactiveAfter,
        activeAfter
      })),
      safes: account.safes
        .filter(({ active }) => active)
        .map(({ chainId, address, guard }) => ({ chainId, address, guard }))
    }
  }
}
