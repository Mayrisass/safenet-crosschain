import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  AttestationV1Struct,
  EthereumEventListenerService,
  EntryPointAbi,
  Event
} from '@safe-global/safenet-nestjs-shared'
import { parseAbiItem } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { TransactionService } from './transaction.service'

@Injectable()
export class TransactionEventsListener implements OnModuleInit {
  private readonly logger: Logger = new Logger(TransactionEventsListener.name)

  private readonly chainIds: Array<number>
  private readonly entrypoints: Record<number, SmartContractConfig>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(TransactionService)
    private readonly transactionService: TransactionService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
  }

  async onModuleInit() {
    // Register event listener for Safenet attestation
    for (const chainId of this.chainIds) {
      this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_attestation',
        chainId,
        onEventCallback: this.onSafenetAttestation.bind(this),
        eventDefinition: {
          address: this.entrypoints[chainId].address,
          event: parseAbiItem([
            ...AttestationV1Struct,
            'event SafenetAttestation(bytes32 indexed attestationHash, AttestationV1 attestation)'
          ])
        },
        options: {
          startBlock: this.entrypoints[chainId].start_block
        }
      })
    }
  }

  /**
   * Receives `SafenetAttestation` event
   * @param event The event
   */
  async onSafenetAttestation(event: Event<typeof EntryPointAbi, 'SafenetAttestation'>) {
    this.logger.debug({ msg: 'onSafenetAttestation', event })

    await this.transactionService.handleSafenetAttestation({
      chainId: event.chainId,
      safeTxHash: event.args.attestation.safeTxHash,
      attestationHash: event.args.attestationHash,
      fulfilledAt: new Date(Number(event.args.attestation.timestamp) * 1000)
    })
  }
}
