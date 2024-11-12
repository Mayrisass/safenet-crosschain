import { Inject, Injectable, Logger } from '@nestjs/common'
import { Address } from 'viem'
import SafeApiKit, { SafeMultisigTransactionListResponse } from '@safe-global/api-kit'
import { Safe } from './safe.type'
import { ConfigService } from '@nestjs/config'
import { SafeNotDeployedError } from './safe.error'
import { z } from 'zod'
import { zc } from '../validation/zod.custom'
import { ZodValidationError } from '../validation/zod.error'
import fetch from 'node-fetch'

export const KnownContractResponseSchema = z.object({
  address: zc.address(),
  name: z.string(),
  displayName: z.string(),
  logoUri: z.string().url(),
  contractAbi: z.string().nullable(),
  trustedForDelegateCall: z.boolean()
})
export type KnownContractResponse = z.infer<typeof KnownContractResponseSchema>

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
    try {
      const { owners, threshold, nonce, version, guard } = await apiKit.getSafeInfo(safeAddress)
      return { chainId, address: safeAddress, owners, threshold, nonce, version, guard }
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'Not Found') {
        throw new SafeNotDeployedError(chainId, safeAddress)
      }
      throw error
    }
  }

  /**
   * Find the pending (non-executed) and confirmed (enough signatures) transactions
   * from the transactions-service. Ordered by nonce.
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @returns {SafeMultisigTransactionListResponse} List of SafeMultisigTransactionResponse
   */
  async getPendingMultisigTransactions({
    chainId,
    safeAddress,
    limit
  }: {
    chainId: number
    safeAddress: Address
    limit?: number
  }): Promise<SafeMultisigTransactionListResponse> {
    const apiKit = this.init(chainId)
    const txs = await apiKit.getPendingTransactions(safeAddress, { hasConfirmations: true, ordering: 'nonce', limit })
    return txs
  }

  async getKnownContracts(chainId: number, contractAddress: Address): Promise<KnownContractResponse | undefined> {
    const txServiceUrl = this.configService.getOrThrow<string>(`txs_services.${chainId}`)
    const response = await fetch(`${txServiceUrl}/v1/contracts/${contractAddress}/`)
    if (!response.ok) {
      return
    }
    const result = await response.json()
    const { data, success, error } = KnownContractResponseSchema.safeParse(result)
    if (!success) {
      throw new ZodValidationError(error)
    }
    return data
  }
}
