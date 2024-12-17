import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { Address, Hex } from 'viem'

import { RelayerService } from '../relayer/relayer.service'

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name)

  private readonly processorSafes: Record<number, Address>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService
  ) {
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }
}
