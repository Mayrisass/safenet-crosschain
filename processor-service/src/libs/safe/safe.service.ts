import { Inject, Injectable, Logger } from '@nestjs/common'
import ProtocolKit from '@safe-global/protocol-kit'
import { Address, encodeFunctionData, Hash, Hex } from 'viem'
import { SafeNotDeployedError } from './safe.error'
import { MetaTransactionData, safe_1_4_1_ContractArtifacts, SafeTransaction } from '@safe-global/safe-core-sdk-types'
import { ConfigService } from '@nestjs/config'

@Injectable()
export class SafeService {
  private logger: Logger = new Logger(SafeService.name)

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService
  ) {}

  private init(chainId: number, safeAddress: Address, signer?: Hex): Promise<ProtocolKit> {
    const rpcEndpoint = this.configService.getOrThrow<string>(`rpc_endpoints.${chainId}`)
    try {
      return ProtocolKit.init({
        provider: rpcEndpoint,
        safeAddress,
        signer
      })
    } catch (_error) {
      throw new SafeNotDeployedError(chainId, safeAddress)
    }
  }

  async createSafeTransaction({
    chainId,
    safeAddress,
    transactions,
    nonce
  }: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
    nonce?: number
  }): Promise<SafeTransaction> {
    const protocolKit = await this.init(chainId, safeAddress)
    const safeTransaction = await protocolKit.createTransaction({ transactions, options: { nonce } })

    return safeTransaction
  }

  async signSafeTransaction({
    chainId,
    safeAddress,
    signerKey,
    safeTransaction
  }: {
    chainId: number
    safeAddress: Address
    signerKey: Hex
    safeTransaction: SafeTransaction
  }): Promise<SafeTransaction> {
    const protocolKit = await this.init(chainId, safeAddress, signerKey)
    const signedSafeTransaction = await protocolKit.signTransaction(safeTransaction)

    return signedSafeTransaction
  }

  async executeSafeTransaction({
    chainId,
    safeAddress,
    relayerKey,
    safeTransaction
  }: {
    chainId: number
    safeAddress: Address
    relayerKey: Hex
    safeTransaction: SafeTransaction
  }): Promise<Hash> {
    const protocolKit = await this.init(chainId, safeAddress, relayerKey)
    const transactionResponse = await protocolKit.executeTransaction(safeTransaction)

    return transactionResponse.hash as Hash
  }

  static encodeSafeExecTransaction({
    to,
    value,
    data,
    operation,
    safeTxGas,
    baseGas,
    gasPrice,
    gasToken,
    refundReceiver,
    signatures
  }: {
    to: Address
    value: bigint
    data: Hex
    operation: number
    safeTxGas: bigint
    baseGas: bigint
    gasPrice: bigint
    gasToken: Address
    refundReceiver: Address
    signatures: Hex
  }): Hex {
    return encodeFunctionData({
      abi: safe_1_4_1_ContractArtifacts.abi,
      functionName: 'execTransaction',
      args: [to, value, data, operation, safeTxGas, baseGas, gasPrice, gasToken, refundReceiver, signatures]
    })
  }
}
