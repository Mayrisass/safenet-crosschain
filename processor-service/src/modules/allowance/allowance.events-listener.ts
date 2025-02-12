import { forwardRef, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { EthereumEventListenerService, Event } from '@safe-global/safenet-nestjs-shared'
import { Address, erc20Abi, getAddress, parseAbiItem } from 'viem'

import { AllowanceService } from './allowance.service'

export const AllowanceEvent = parseAbiItem([
  'event Approval(address indexed owner, address indexed spender, uint256 value)'
])

@Injectable()
export class AllowanceEventsListener implements OnModuleInit {
  private readonly logger = new Logger(AllowanceEventsListener.name)
  private readonly tokens: Record<string, Record<number, Address>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(forwardRef(() => AllowanceService))
    private readonly allowanceService: AllowanceService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  async onModuleInit() {
    for (const token of Object.keys(this.tokens)) {
      for (const chainId of Object.keys(this.tokens[token])) {
        const tokenAddress = this.tokens[token][chainId]

        await this.ethereumEventListenerService.registerEventListener({
          jobName: `erc20-approval-${token}`,
          chainId: Number(chainId),
          onEventCallback: this.onApproval.bind(this),
          eventDefinition: {
            address: tokenAddress,
            event: AllowanceEvent
          },
          options: {
            startBlock: 0n //TODO should the lowest block number of all the safenet accounts?
          }
        })
      }
    }
  }

  /**
   * Receives `Approval` event
   * @param event The event
   */
  async onApproval(event: Event<typeof erc20Abi, 'Approval'>): Promise<void> {
    this.logger.debug({ msg: 'onApproval', event })

    const owner = getAddress(event.args.owner)
    const spender = getAddress(event.args.spender)

    await this.allowanceService.handleAllowance({
      chainId: event.chainId,
      safe: owner,
      spender,
      token: event.address
    })
  }
}
