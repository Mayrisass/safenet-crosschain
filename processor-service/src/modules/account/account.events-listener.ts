import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumEventListenerService, Event, GuaranteeEngineAbi } from '@safe-global/safenet-nestjs-shared'
import { Address, getAddress, Hex, parseAbiItem, slice } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { AccountService } from './account.service'

@Injectable()
export class AccountEventsListener implements OnModuleInit {
  private readonly logger = new Logger(AccountEventsListener.name)

  private readonly chainIds: Array<number>
  private readonly guards: Record<number, SmartContractConfig>
  private readonly homeChainId: number
  private readonly guaranteeEngineAddress: Address
  private readonly guaranteeEngineStartBlock: bigint

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(AccountService)
    private readonly accountService: AccountService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.guards = configService.getOrThrow<Record<number, SmartContractConfig>>('guards')
    this.homeChainId = configService.getOrThrow<number>('home_chain')
    this.guaranteeEngineAddress = this.configService.getOrThrow<Address>('guarantee_engine.address')
    this.guaranteeEngineStartBlock = this.configService.getOrThrow<bigint>('guarantee_engine.start_block')
  }

  async onModuleInit() {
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
   * Receives `ChangedGuard` event
   * @param event The event
   */
  async onChangedGuard(event: Event): Promise<void> {
    this.logger.debug({ msg: 'onChangedGuard', event })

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
      await this.accountService.registerSafe({ safeAddress, chainId, blockNumber: event.block.number! })
    } else {
      await this.accountService.unregisterSafe({ safeAddress, chainId })
    }
  }

  /**
   * Receives `GuaranteeInstalled` event
   * @param event The event
   */
  async onGuaranteeInstalled(event: Event<typeof GuaranteeEngineAbi, 'GuaranteeInstalled'>): Promise<void> {
    this.logger.debug({ msg: 'onGuaranteeInstalled', event })

    const handle = getAddress(event.args.account)
    const guaranteeAddress = getAddress(event.args.guarantee)
    const blockTime = new Date(Number(event.block.timestamp) * 1000)

    await this.accountService.handleGuaranteeInstalled({
      handle,
      guaranteeAddress,
      activeAfter: blockTime
    })
  }

  /**
   * Receives `GuaranteeUninstalled` event
   * @param event The event
   */
  async onGuaranteeUninstalled(event: Event<typeof GuaranteeEngineAbi, 'GuaranteeUninstalled'>): Promise<void> {
    this.logger.debug({ msg: 'onGuaranteeUninstalled', event })

    const handle = getAddress(event.args.account)
    const guaranteeAddress = getAddress(event.args.guarantee)
    const blockTime = new Date(Number(event.block.timestamp) * 1000)

    await this.accountService.handleGuaranteeUninstalled({
      handle,
      guaranteeAddress,
      inactiveAfter: blockTime
    })
  }

  /**
   * Receives `GuaranteeUnregistered` event
   * @param event The event
   */
  async onGuaranteeUnregistered(event: Event<typeof GuaranteeEngineAbi, 'GuaranteeUnregistered'>): Promise<void> {
    this.logger.debug({ msg: 'onGuaranteeUnregistered', event })

    const guaranteeAddress = getAddress(event.args.guarantee)
    const unregisteredFrom = new Date(Number(event.args.unregisteredFrom) * 1000)

    await this.accountService.handleGuaranteeUnregistered({
      guaranteeAddress,
      unregisteredFrom
    })
  }
}
