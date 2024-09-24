import { Injectable, Logger } from '@nestjs/common'
import ProtocolKit from '@safe-global/protocol-kit'
import { RPC_ENDPOINTS } from '../config/config.static'
import { Address, encodeFunctionData, Hash, Hex } from 'viem'
import { SafeNotDeployed } from './safe.error'
import { MetaTransactionData, safe_1_4_1_ContractArtifacts, SafeTransaction } from '@safe-global/safe-core-sdk-types'

export type Safe = Readonly<{
  address: Address
  owners: Address[]
  nonce: number
  threshold: number
  version: string
  guard: Address
}>

const init = async (chainId: number, safeAddress: Address, signer?: Hex): Promise<ProtocolKit> => {
  try {
    return ProtocolKit.init({
      provider: RPC_ENDPOINTS[chainId],
      safeAddress,
      signer
    })
  } catch (_error) {
    throw new SafeNotDeployed(chainId, safeAddress)
  }
}

@Injectable()
export class SafeService {
  private logger: Logger = new Logger(SafeService.name)

  async loadSafe({ chainId, safeAddress }: { chainId: number; safeAddress: Address }): Promise<Safe> {
    const protocolKit = await init(chainId, safeAddress)
    const [owners, threshold, nonce, version, guard] = await Promise.all([
      protocolKit.getOwners(),
      protocolKit.getThreshold(),
      protocolKit.getNonce(),
      protocolKit.getContractVersion(),
      protocolKit.getGuard()
    ])

    return { address: safeAddress, owners, threshold, nonce, version, guard }
  }

  async createSafeTransaction({
    chainId,
    safeAddress,
    transactions
  }: {
    chainId: number
    safeAddress: Address
    transactions: MetaTransactionData[]
  }): Promise<SafeTransaction> {
    const protocolKit = await init(chainId, safeAddress)
    const safeTransaction = await protocolKit.createTransaction({ transactions })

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
    const protocolKit = await init(chainId, safeAddress, signerKey)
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
    const protocolKit = await init(chainId, safeAddress, relayerKey)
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
