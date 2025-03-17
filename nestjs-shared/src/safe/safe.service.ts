import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import ProtocolKit, { SafeAccountConfig } from '@safe-global/protocol-kit'
import { SENTINEL_ADDRESS } from '@safe-global/protocol-kit/dist/src/utils/constants'
import {
  MetaTransactionData,
  safe_1_4_1_ContractArtifacts,
  SafeMultisigConfirmationResponse,
  SafeTransaction,
  SignatureTypes,
  Transaction
} from '@safe-global/types-kit'
import { Address, concatHex, encodeFunctionData, getAddress, Hash, Hex, padHex, slice, sliceHex, toHex } from 'viem'

import { SAFE_VERSION } from '../constants'
import { EthereumService } from '../ethereum'
import { AccountDeploymentError, SafeNotDeployedError } from './safe.error'
import { slotFallback, slotGuard, slotSingleton } from './safe.storageproof.utils'
import { Safe } from './safe.type'

@Injectable()
export class SafeService {
  private logger: Logger = new Logger(SafeService.name)
  static readonly SIGNATURE_LENGTH_BYTES = 65

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService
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

  private async initPredictedSafeProtocolKit({
    chainId,
    safeAccountConfig,
    saltNonce
  }: {
    chainId: number
    safeAccountConfig: SafeAccountConfig
    saltNonce: string
  }): Promise<ProtocolKit> {
    const rpcEndpoint = this.configService.getOrThrow<string>(`rpc_endpoints.${chainId}`)
    try {
      return await ProtocolKit.init({
        provider: rpcEndpoint,
        predictedSafe: {
          safeAccountConfig,
          safeDeploymentConfig: {
            deploymentType: 'canonical',
            safeVersion: SAFE_VERSION,
            saltNonce
          }
        },
        isL1SafeSingleton: true
      })
    } catch (_error) {
      throw new AccountDeploymentError(chainId)
    }
  }

  /**
   * Loads the Safe information from the blockchain
   * @param chainId - The chain ID of the Safe
   * @param safeAddress - The address of the Safe
   * @returns The Safe information
   */
  async loadSafe({ chainId, safeAddress }: { chainId: number; safeAddress: Address }): Promise<Safe> {
    const abi = safe_1_4_1_ContractArtifacts.abi

    const [owners, nonce, threshold, version, [modules], singleton, guard, fallbackHandler] =
      await this.ethereumService.readContractMultiCall(chainId, [
        {
          address: safeAddress,
          abi,
          functionName: 'getOwners'
        },
        {
          address: safeAddress,
          abi,
          functionName: 'nonce'
        },
        {
          address: safeAddress,
          abi,
          functionName: 'getThreshold'
        },
        {
          address: safeAddress,
          abi,
          functionName: 'VERSION'
        },
        {
          address: safeAddress,
          abi,
          functionName: 'getModulesPaginated',
          args: [SENTINEL_ADDRESS, 100n]
        },
        {
          address: safeAddress,
          abi,
          functionName: 'getStorageAt',
          args: [BigInt(slotSingleton()), 1n]
        },
        {
          address: safeAddress,
          abi,
          functionName: 'getStorageAt',
          args: [BigInt(slotGuard()), 1n]
        },
        {
          address: safeAddress,
          abi,
          functionName: 'getStorageAt',
          args: [BigInt(slotFallback()), 1n]
        }
      ])

    return {
      chainId,
      address: safeAddress,
      owners: owners.map((o) => getAddress(o)),
      nonce: Number(nonce),
      threshold: Number(threshold),
      version,
      guard: getAddress(slice(guard, 12)),
      fallbackHandler: getAddress(slice(fallbackHandler, 12)),
      modules: modules.map((m) => getAddress(m)),
      singleton: getAddress(slice(singleton, 12))
    }
  }

  async predictSafeAddress({
    chainId,
    safeAccountConfig,
    saltNonce
  }: {
    chainId: number
    safeAccountConfig: SafeAccountConfig
    saltNonce: string
  }): Promise<Address> {
    return (await this.initPredictedSafeProtocolKit({ chainId, safeAccountConfig, saltNonce })).getAddress()
  }

  async createDeploySafeTransaction({
    chainId,
    safeAccountConfig,
    saltNonce
  }: {
    chainId: number
    safeAccountConfig: SafeAccountConfig
    saltNonce: string
  }): Promise<Transaction> {
    return (
      await this.initPredictedSafeProtocolKit({ chainId, safeAccountConfig, saltNonce })
    ).createSafeDeploymentTransaction()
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
    this.logger.debug('Executing Safe Transaction', chainId, safeAddress, safeTransaction)
    const protocolKit = await this.init(chainId, safeAddress, relayerKey)
    const transactionResponse = await protocolKit.executeTransaction(safeTransaction)

    return transactionResponse.hash as Hash
  }

  async encodeSafeTransactionData(
    chainId: number,
    safeAddress: Address,
    safeTransaction: SafeTransaction
  ): Promise<Hex> {
    const protocolKit = await this.init(chainId, safeAddress)
    const encodedTransaction = await protocolKit.getEncodedTransaction(safeTransaction)
    return encodedTransaction as Hex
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

  static encodeSafeSignatureBytesFromConfirmations(confirmations: SafeMultisigConfirmationResponse[]): Hex {
    confirmations.sort((a, b) => a.owner.toLowerCase().localeCompare(b.owner.toLowerCase()))

    let signatureBytes: Hex = '0x'
    let dynamicBytes: Hex = '0x'
    const staticPartLength = SafeService.SIGNATURE_LENGTH_BYTES * confirmations.length

    for (const confirmation of confirmations) {
      if (confirmation.signatureType === SignatureTypes.CONTRACT_SIGNATURE) {
        /* 
          A contract signature has a static part of 65 bytes and the dynamic part that needs to be appended 
          at the end of signature bytes.
          The signature format is
          Signature type == 0
          Constant part: 65 bytes
          {32-bytes signature verifier}{32-bytes dynamic data position}{1-byte signature type}
          Dynamic part (solidity bytes): 32 bytes for the length + signature data 
          {32-bytes signature length}{bytes signature data}
        */

        // The safe-transaction-service stores the static part of the signature in the confirmation object
        // but it's not used for anything, so we need to omit it. The dynamic part starts at 65 bytes
        const dynamicPart = sliceHex(confirmation.signature as Hex, SafeService.SIGNATURE_LENGTH_BYTES)
        const dynamicPartStartingOffset = toHex(staticPartLength + (dynamicBytes.length - 2) / 2, { size: 32 })
        const staticPart = concatHex([
          padHex(confirmation.owner as Hex, { size: 32 }),
          dynamicPartStartingOffset,
          '0x00'
        ])

        signatureBytes = concatHex([signatureBytes, staticPart])
        dynamicBytes = concatHex([dynamicBytes, dynamicPart])
      } else {
        signatureBytes = concatHex([signatureBytes, confirmation.signature as Hex])
      }
    }

    return concatHex([signatureBytes, dynamicBytes])
  }
}
