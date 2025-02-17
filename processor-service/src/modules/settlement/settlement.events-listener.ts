import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  SettlementStruct,
  Event,
  EthereumEventListenerService,
  SettlementEngineAbi
} from '@safe-global/safenet-nestjs-shared'
import { parseAbiItem } from 'viem'

import { SettlementEngineConfig } from '../../libs/config/config.schema'
import { SettlementService } from './settlement.service'

@Injectable()
export class SettlementEventsListener implements OnModuleInit {
  private readonly logger = new Logger(SettlementEventsListener.name)

  private readonly chainIds: Array<number>
  private readonly settlementEngine: Record<number, SettlementEngineConfig>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(SettlementService)
    private readonly settlementService: SettlementService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
    this.settlementEngine = configService.getOrThrow<Record<number, SettlementEngineConfig>>('settlement_engine')
  }

  async onModuleInit() {
    // Register event listeners for Settlement events
    for (const chainId of this.chainIds) {
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_init',
        chainId,
        onEventCallback: this.onSettlementInit.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem([...SettlementStruct, 'event SettlementInitiated(bytes32 settlementHash)'])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_executed',
        chainId,
        onEventCallback: this.onSettlementExecuted.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem(['event SettlementExecuted(bytes32 settlementHash)'])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_challenged',
        chainId,
        onEventCallback: this.onSettlementChallenged.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem(['event SettlementChallenged(bytes32 settlementHash)'])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_proven',
        chainId,
        onEventCallback: this.onSettlementProven.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem(['event SettlementProven(bytes32 settlementHash)'])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_invalidated',
        chainId,
        onEventCallback: this.onSettlementInvalidated.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem(['event SettlementInvalidated(bytes32 settlementHash)'])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
    }
  }

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// EVENTS LISTENER ///////////////////////////
  ///////////////////////////////////////////////////////////////////////

  /**
   * Receives `SettlementInitiated` event
   * @param event The event
   */
  async onSettlementInit(event: Event<typeof SettlementEngineAbi, 'SettlementInitiated'>) {
    this.logger.debug({ msg: 'onSettlementInit', event })

    await this.settlementService.handleSettlementInitiated({
      chainId: event.chainId,
      settlementHash: event.args.settlementHash,
      transactionHash: event.transactionHash,
      transactionDate: new Date(Number(event.block.timestamp) * 1000)
    })
  }

  /**
   * Receives `SettlementExecuted` event
   * @param event The event
   */
  async onSettlementExecuted(event: Event<typeof SettlementEngineAbi, 'SettlementExecuted'>) {
    this.logger.debug({ msg: 'onSettlementExecuted', event })

    await this.settlementService.handleSettlementExecuted({
      chainId: event.chainId,
      settlementHash: event.args.settlementHash,
      transactionHash: event.transactionHash,
      transactionDate: new Date(Number(event.block.timestamp) * 1000)
    })
  }

  /**
   * Receives `SettlementChallenged` event
   * @param event The event
   */
  async onSettlementChallenged(event: Event<typeof SettlementEngineAbi, 'SettlementChallenged'>) {
    this.logger.debug({ msg: 'onSettlementChallenged', event })

    await this.settlementService.handleSettlementChallenged({
      chainId: event.chainId,
      settlementHash: event.args.settlementHash,
      challenger: event.args.challenger,
      transactionHash: event.transactionHash,
      transactionDate: new Date(Number(event.block.timestamp) * 1000)
    })
  }

  /**
   * Receives `SettlementProven` event
   * @param event The event
   */
  async onSettlementProven(event: Event<typeof SettlementEngineAbi, 'SettlementProven'>) {
    this.logger.debug({ msg: 'onSettlementProven', event })

    await this.settlementService.handleSettlementProven({
      chainId: event.chainId,
      settlementHash: event.args.settlementHash
    })
  }

  /**
   * Receives `SettlementInvalidated` event
   * @param event The event
   */
  async onSettlementInvalidated(event: Event<typeof SettlementEngineAbi, 'SettlementInvalidated'>) {
    this.logger.debug({ msg: 'onSettlementInvalidated', event })

    await this.settlementService.handleSettlementInvalidated({
      chainId: event.chainId,
      settlementHash: event.args.settlementHash
    })
  }
}
