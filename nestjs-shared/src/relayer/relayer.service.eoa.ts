import { Inject, Injectable, Logger } from '@nestjs/common'
import { MetaTransactionData } from '@safe-global/types-kit'
import { Address, createWalletClient, Hash, Hex, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

import { EthereumService } from '../ethereum/ethereum.service'
import { SafeService } from '../safe/safe.service'
import { RelayerModuleOptionsEOA } from './relayer.module'
import { RelayerService } from './relayer.service'

@Injectable()
export class RelayerServiceEOA extends RelayerService {
  private readonly logger = new Logger(RelayerServiceEOA.name)

  constructor(
    @Inject('RELAYER_MODULE_OPTIONS')
    private readonly options: RelayerModuleOptionsEOA,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(SafeService)
    readonly safeService: SafeService
  ) {
    super(options.mode, safeService)
  }

  /**
   * Relays an Ethereum transaction
   * @param request - The request object containing the chainId, to, value, and data
   * @returns The transaction hash of the relayed transaction
   */
  async relayEthTx(request: { chainId: number; to: Address; value: bigint; data: Hex }): Promise<Hash> {
    const { chain, transport } = this.ethereumService.getClient(request.chainId)

    const walletClient = createWalletClient({
      account: privateKeyToAccount(this.options.private_key),
      chain,
      transport: http(transport.url)
    })

    const hash = await walletClient.sendTransaction({
      to: request.to,
      value: request.value,
      data: request.data,
      chain
    })

    return hash
  }

  /**
   * Relays a single or batch of transactions to the Safe using Safe APIKit SDK
   * @param request - The request object containing the chainId, safeAddress, transactions, and signerKey
   * @returns The transactionhash of the relayed transaction
   */
  async relaySafeTx(request: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
    signerKey: Hex
    nonceIncrement?: number
  }): Promise<Hash> {
    // Prepare and sign the Safe transaction
    const signedSafeTransaction = await this.prepareSafeTransaction(request)

    // Relay the transaction
    const hash = await this.safeService.executeSafeTransaction({
      chainId: request.chainId,
      safeAddress: request.safeAddress,
      relayerKey: this.options.private_key,
      safeTransaction: signedSafeTransaction
    })

    this.logger.log({ msg: 'Transaction relayed', hash })

    return hash
  }
}
