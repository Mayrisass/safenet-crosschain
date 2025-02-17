import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  Event,
  EthereumEventListenerService,
  SafenetAttestationHandlerAbi,
  SafenetProtocolGuaranteesAbi
} from '@safe-global/safenet-nestjs-shared'
import { parseAbiItem } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { ChallengeService } from './challenge.service'

@Injectable()
export class ChallengeEventsListener implements OnModuleInit {
  private readonly logger = new Logger(ChallengeEventsListener.name)

  private readonly homeChainId: number
  private readonly attestationHandler: SmartContractConfig
  private readonly protocolGuarantees: SmartContractConfig
  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService,
    @Inject(ChallengeService)
    private readonly challengeService: ChallengeService
  ) {
    this.homeChainId = configService.getOrThrow<number>('home_chain')
    this.attestationHandler = configService.getOrThrow<SmartContractConfig>('attestation_handler')
    this.protocolGuarantees = configService.getOrThrow<SmartContractConfig>('protocol_guarantees')
  }

  async onModuleInit() {
    await this.ethereumEventListenerService.registerEventListener({
      jobName: 'safenet_attestation_recorded',
      chainId: this.homeChainId,
      onEventCallback: this.onSafenetAttestationRecorded.bind(this),
      eventDefinition: {
        address: this.attestationHandler.address,
        event: parseAbiItem(['event SafenetAttestationRecorded(bytes32 attestationHash)'])
      },
      options: {
        startBlock: this.attestationHandler.start_block
      }
    })

    await this.ethereumEventListenerService.registerEventListener({
      jobName: 'safenet_protocol_guarantee_proven',
      chainId: this.homeChainId,
      onEventCallback: this.onProtocolGuaranteeProven.bind(this),
      eventDefinition: {
        address: this.protocolGuarantees.address,
        event: parseAbiItem(['event ProtocolGuaranteeProven(bytes32 attestationHash)'])
      },
      options: {
        startBlock: this.protocolGuarantees.start_block
      }
    })
  }

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// EVENTS LISTENER ///////////////////////////
  ///////////////////////////////////////////////////////////////////////

  /**
   * Receives `SafenetAttestationRecorded` event
   * @param event The event
   */
  async onSafenetAttestationRecorded(event: Event<typeof SafenetAttestationHandlerAbi, 'SafenetAttestationRecorded'>) {
    this.logger.debug({ msg: 'onSafenetAttestationRecorded', event })

    await this.challengeService.handleAttestationRecorded({ attestationHash: event.args.attestationHash })
  }

  /**
   * Receives `ProtocolGuaranteeProven` event
   * @param event The event
   */
  async onProtocolGuaranteeProven(event: Event<typeof SafenetProtocolGuaranteesAbi, 'ProtocolGuaranteeProven'>) {
    this.logger.debug({ msg: 'onProtocolGuaranteeProven', event })

    await this.challengeService.handleProtocolGuaranteeProven({ attestationHash: event.args.attestationHash })
  }
}
