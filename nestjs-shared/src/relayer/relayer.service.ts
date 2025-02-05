import { Inject, Injectable, Logger } from '@nestjs/common'
import { MetaTransactionData } from '@safe-global/types-kit'
import { Address, createWalletClient, Hash, Hex, http } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

import { EthereumService } from '../ethereum/ethereum.service'
import { SafeService } from '../safe/safe.service'
import { SafeTransactionService } from '../safe/safe.transaction.service'
import { RelayerModuleOptions } from './relayer.module'

@Injectable()
export class RelayerService {
  private readonly logger = new Logger(RelayerService.name)

  private readonly options: RelayerModuleOptions

  constructor(
    @Inject('RELAYER_MODULE_OPTIONS')
    options: RelayerModuleOptions,
    @Inject(SafeService)
    private readonly safeService: SafeService,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService
  ) {
    this.options = options
  }

  /**
   * Relays an Ethereum transaction
   * @param request - The request object containing the chainId, to, value, and data
   * @returns The transaction hash of the relayed transaction
   */
  async relayEthTx(request: { chainId: number; to: Address; value: bigint; data: Hex }): Promise<Hash> {
    const { chain, transport } = this.ethereumService.getClient(request.chainId)

    const walletClient = createWalletClient({
      account: privateKeyToAccount(this.options.privateKey),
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
      relayerKey: this.options.privateKey,
      safeTransaction: signedSafeTransaction
    })

    this.logger.log({ msg: 'Transaction relayed', hash })

    return hash
  }
}
