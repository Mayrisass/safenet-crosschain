import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { MetaTransactionData } from '@safe-global/safe-core-sdk-types'
import { Address, Hash, Hex } from 'viem'

import { SafeService } from '../../libs/safe/safe.service'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'

@Injectable()
export class RelayerService {
  private readonly logger = new Logger(RelayerService.name)

  private readonly relayerPKey: Hex

  constructor(
    @Inject(ConfigService)
    configService: ConfigService,
    @Inject(SafeService)
    private readonly safeService: SafeService,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService
  ) {
    this.relayerPKey = configService.getOrThrow<Hex>('relayer.signing_key')
  }

  /**
   * Relays a single or batch of transactions to the Safe using Safe APIKit SDK
   * @param request - The request object containing the chainId, safeAddress, transactions, and signerKey
   * @returns The transactionhash of the relayed transaction
   */
  async relay(request: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
    signerKey: Hex
    nonceIncrement?: number
  }): Promise<Hash> {
    const safe = await this.safeTransactionService.loadSafe({
      chainId: request.chainId,
      safeAddress: request.safeAddress
    })

    // Bundle both txs into a multisend tx
    const safeTransaction = await this.safeService.createSafeTransaction({
      chainId: request.chainId,
      safeAddress: request.safeAddress,
      transactions: request.transactions,
      nonce: safe.nonce + (request.nonceIncrement ?? 0)
    })

    // Sign the transaction
    const signedSafeTransaction = await this.safeService.signSafeTransaction({
      chainId: request.chainId,
      safeAddress: request.safeAddress,
      signerKey: request.signerKey,
      safeTransaction
    })

    // Relay the transaction
    const hash = await this.safeService.executeSafeTransaction({
      chainId: request.chainId,
      safeAddress: request.safeAddress,
      relayerKey: this.relayerPKey,
      safeTransaction: signedSafeTransaction
    })

    this.logger.log({ msg: 'Transaction relayed', hash })

    return hash
  }
}
