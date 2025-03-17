import { GelatoRelay } from '@gelatonetwork/relay-sdk-viem'
import { Inject, Injectable, Logger } from '@nestjs/common'
import { MetaTransactionData } from '@safe-global/types-kit'
import { Address, Hash, Hex } from 'viem'

import { SafeService } from '../safe/safe.service'
import { RelayerModuleOptionsGelato } from './relayer.module'
import { RelayerService } from './relayer.service'

@Injectable()
export class RelayerServiceGelato extends RelayerService {
  private readonly logger = new Logger(RelayerServiceGelato.name)

  private readonly relayer: GelatoRelay

  constructor(
    @Inject('RELAYER_MODULE_OPTIONS')
    private readonly options: RelayerModuleOptionsGelato,
    @Inject(SafeService)
    readonly safeService: SafeService
  ) {
    super(options.mode, safeService)
    this.relayer = new GelatoRelay()
  }

  async relayEthTx(request: { chainId: number; to: Address; value: bigint; data: Hex }): Promise<Hash> {
    // Relay the Ethereum transaction to Gelato Relayer
    const { taskId } = await this.relayer.sponsoredCall(
      {
        chainId: BigInt(request.chainId),
        target: request.to,
        data: request.data
      },
      this.options.gelato_api_key
    )
    this.logger.log({ msg: 'Transaction relayed via Gelato', taskId })

    return taskId as Hash
  }

  async relaySafeTx(request: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
    signerKey: Hex
    nonceIncrement?: number
  }): Promise<Hash> {
    // Prepare and sign the Safe transaction
    const signedSafeTransaction = await this.prepareSafeTransaction(request)

    // Encode the Safe transaction
    const encodedTransaction = await this.safeService.encodeSafeTransactionData(
      request.chainId,
      request.safeAddress,
      signedSafeTransaction
    )

    // Relay the Safe transaction to Gelato Relayer
    const { taskId } = await this.relayer.sponsoredCall(
      {
        chainId: BigInt(request.chainId),
        target: request.safeAddress,
        data: encodedTransaction
      },
      this.options.gelato_api_key
    )

    this.logger.log({ msg: 'Transaction relayed via Gelato', taskId })

    return taskId as Hash
  }
}
