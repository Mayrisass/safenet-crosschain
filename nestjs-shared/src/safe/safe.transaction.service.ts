import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import SafeApiKit, { SafeCreationInfoResponse, SafeMultisigTransactionListResponse } from '@safe-global/api-kit'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import fetch from 'node-fetch'
import { Address, Hash } from 'viem'
import { z } from 'zod'

import { zc } from '../validation/zod.custom'
import { ZodValidationError } from '../validation/zod.error'
import { InvalidSafeTxHashError, SafeNotDeployedError, TransactionNotFoundError } from './safe.error'
import { Safe } from './safe.type'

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
   * @returns Safe { chainId, address: safeAddress, owners, threshold, nonce, version, guard, fallbackHandler, modules, singleton }
   */
  async loadSafe({ chainId, safeAddress }: { chainId: number; safeAddress: Address }): Promise<Safe> {
    const apiKit = this.init(chainId)
    try {
      const safeInfo = await apiKit.getSafeInfo(safeAddress)
      return {
        chainId,
        address: safeAddress,
        owners: safeInfo.owners as Address[],
        threshold: safeInfo.threshold,
        // The api-kit is returning a string wrongfully typed as number here.
        nonce: Number(safeInfo.nonce),
        version: safeInfo.version,
        guard: safeInfo.guard as Address,
        fallbackHandler: safeInfo.fallbackHandler as Address,
        modules: safeInfo.modules as Address[],
        // See https://github.com/safe-global/safe-core-sdk/issues/1088
        singleton: safeInfo['masterCopy'] as Address
      }
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'Not Found') {
        throw new SafeNotDeployedError(chainId, safeAddress)
      }
      throw error
    }
  }

  /**
   * Get a multisig transaction by safeTxHash
   * @param chainId Chain ID
   * @param safeTxHash Safe transaction hash
   * @returns SafeMultisigTransactionResponse
   */
  async getMultisigTransaction(chainId: number, safeTxHash: Hash): Promise<SafeMultisigTransactionResponse> {
    const apiKit = this.init(chainId)
    try {
      const tx = await apiKit.getTransaction(safeTxHash)
      return tx
    } catch (error: unknown) {
      if (error instanceof Error && error.message === 'Not Found') {
        throw new TransactionNotFoundError(chainId, safeTxHash)
      }
      if (error instanceof Error && error.message === 'Invalid safeTxHash') {
        throw new InvalidSafeTxHashError(safeTxHash)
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

  /**
   * Get the creation info of a Safe from the transactions-service
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @returns SafeCreationInfoResponse
   */
  async getSafeCreation(chainId: number, safeAddress: Address): Promise<SafeCreationInfoResponse> {
    const apiKit = this.init(chainId)
    const safeCreation = await apiKit.getSafeCreationInfo(safeAddress)
    return safeCreation
  }

  /**
   * Get the known contracts from the transactions-service
   * @param chainId Chain ID
   * @param contractAddress Address of the contract
   * @returns KnownContractResponse
   */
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
