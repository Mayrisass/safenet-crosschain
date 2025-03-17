import { MetaTransactionData, SafeTransaction } from '@safe-global/types-kit'
import { Address, Hash, Hex } from 'viem'

import { SafeService } from '../safe/safe.service'
import { RELAYER_MODE } from './relayer.module'

/**
 * The relayer service
 */
export abstract class RelayerService {
  constructor(
    public readonly mode: RELAYER_MODE,
    protected readonly safeService: SafeService
  ) {}

  /**
   * Relays an Ethereum transaction
   * @param request - The request object
   * @parans request.chainId - The chainId of the transaction
   * @parans request.to - The address of the recipient
   * @parans request.value - The value of the transaction
   * @parans request.data - The data of the transaction
   * @returns The transaction identifier (txhash or taskId)
   */
  public abstract relayEthTx(request: { chainId: number; to: Address; value: bigint; data: Hex }): Promise<Hash>

  /**
   * Relays a Safe transaction
   * @param request - The request object
   * @parans request.chainId - The chainId of the transaction
   * @parans request.safeAddress - The address of the Safe
   * @parans request.transactions - The transactions to be executed
   * @parans request.signerKey - The key of the signer
   * @parans request.nonceIncrement - The nonce increment
   * @returns The transaction identifier (txhash or taskId)
   */
  public abstract relaySafeTx(request: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
    signerKey: Hex
    nonceIncrement?: number
  }): Promise<Hash>

  /**
   * Prepares and signs a Safe transaction
   * @param request - The request object
   * @parans request.chainId - The chainId of the transaction
   * @parans request.safeAddress - The address of the Safe
   * @parans request.transactions - The transactions to be executed
   * @parans request.signerKey - The key of the signer
   * @parans request.nonceIncrement - The nonce increment
   * @returns The signed Safe transaction
   */
  protected async prepareSafeTransaction(request: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
    signerKey: Hex
    nonceIncrement?: number
  }): Promise<SafeTransaction> {
    const safe = await this.safeService.loadSafe({
      chainId: request.chainId,
      safeAddress: request.safeAddress
    })

    // Create the Safe transaction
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

    return signedSafeTransaction
  }
}
