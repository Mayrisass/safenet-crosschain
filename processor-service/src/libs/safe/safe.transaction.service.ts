import { Inject, Injectable, Logger } from '@nestjs/common'
import { Address } from 'viem'
import SafeApiKit from '@safe-global/api-kit'
import { Safe } from './safe.type'
import { SafeMultisigTransactionResponse } from '@safe-global/safe-core-sdk-types'
import { ConfigService } from '@nestjs/config'

@Injectable()
export class SafeTransactionService {
  private logger: Logger = new Logger(SafeTransactionService.name)

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService
  ) {}

  /**
   * Initialize Safe APIKit
   * @param chainId Chain ID
   * @returns SafeApiKit
   */
  private init(chainId: number): SafeApiKit {
    return new SafeApiKit({
      chainId: BigInt(chainId),
      txServiceUrl: this.configService.get<string>(`txs_services.${chainId}`)
    })
  }

  /**
   * Fetch information about a Safe
   * from the transactions-service
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @returns Safe { chainId, address: safeAddress, owners, threshold, nonce, version, guard }
   */
  async loadSafe({ chainId, safeAddress }: { chainId: number; safeAddress: Address }): Promise<Safe> {
    const apiKit = this.init(chainId)
    const { owners, threshold, nonce, version, guard } = await apiKit.getSafeInfo(safeAddress)
    return { chainId, address: safeAddress, owners, threshold, nonce, version, guard }
  }

  /**
   * Find the pending (non-executed) and confirmed (enough signatures) transactions
   * from the transactions-service
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @returns List of SafeMultisigTransactionResponse
   */
  async getPendingMultisigTransactions({
    chainId,
    safeAddress
  }: {
    chainId: number
    safeAddress: Address
  }): Promise<SafeMultisigTransactionResponse[]> {
    const apiKit = this.init(chainId)
    const txs = await apiKit.getPendingTransactions(safeAddress)
    return txs.results.filter((tx) => tx.confirmations && tx.confirmations?.length >= tx.confirmationsRequired)
  }
}
