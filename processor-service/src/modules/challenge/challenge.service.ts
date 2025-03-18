import { Inject } from '@nestjs/common'
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  AttestationHeaderStruct,
  DebitStruct,
  EntryPointAbi,
  EthereumService,
  hashDebits,
  hashRecords,
  hashSpends,
  MessageSenderAbi,
  OmitDBKeysRecursively,
  RelayerService,
  SafenetAttestationHandlerAbi,
  SafenetProtocolGuaranteesAbi,
  SpendStruct
} from '@safe-global/safenet-nestjs-shared'
import { SettlementEngineConfig, SmartContractConfig } from 'src/libs/config/config.schema'
import { Address, encodeAbiParameters, encodeFunctionData, Hash, Hex, parseAbiParameters } from 'viem'

import { ChallengePersistence } from '../persistence/challenge.persistence'
import {
  ChallengeStatus,
  SafenetTransactionChallengeEntity
} from '../persistence/entity/safenet-transaction-challenge.entity'
import { ChallengeNotFoundException, TransactionNotFoundException } from '../persistence/persistence.error'
import { TransactionService } from '../transaction/transaction.service'
import { InsufficientETHBalanceError } from './challenge.error'

@Injectable()
export class ChallengeService {
  private readonly logger = new Logger(ChallengeService.name)

  private readonly homeChain: number
  private readonly processorSafes: Record<number, Address>
  private readonly processorPKey: Hex
  private readonly attestationHandler: SmartContractConfig
  private readonly protocolGuarantees: SmartContractConfig
  private readonly entrypoints: Record<number, SmartContractConfig>
  private readonly settlementEngines: Record<number, SettlementEngineConfig>
  private readonly messageSender: Record<number, SmartContractConfig>
  private readonly messageReceiver: Record<number, SmartContractConfig>

  constructor(
    @Inject(ConfigService)
    configService: ConfigService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService,
    @Inject(TransactionService)
    private readonly transactionService: TransactionService,
    @Inject(ChallengePersistence)
    private readonly challengePersistence: ChallengePersistence
  ) {
    this.homeChain = configService.getOrThrow<number>('home_chain')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.attestationHandler = configService.getOrThrow<SmartContractConfig>('attestation_handler')
    this.protocolGuarantees = configService.getOrThrow<SmartContractConfig>('protocol_guarantees')
    this.entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
    this.settlementEngines = configService.getOrThrow<Record<number, SettlementEngineConfig>>('settlement_engine')
    this.messageSender = configService.getOrThrow<Record<number, SmartContractConfig>>('message_sender')
    this.messageReceiver = configService.getOrThrow<Record<number, SmartContractConfig>>('message_receiver')
  }

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// HANDLERS ////////////////////////////////
  ///////////////////////////////////////////////////////////////////////

  /**
   * Handles the `SafenetAttestationRecorded` event
   * @param attestationHash The attestation hash
   * @throws TransactionNotFoundException
   * @throws ChallengeNotFoundException
   */
  async handleAttestationRecorded({ attestationHash }: { attestationHash: Hash }): Promise<void> {
    this.logger.debug({ msg: 'handleAttestationRecorded', attestationHash })

    // Find the transaction by its attestation hash
    const tx = await this.transactionService.getTransactionByAttestationHash(attestationHash)
    if (!tx) {
      throw new TransactionNotFoundException({ attestationHash })
    }

    // Find the challenge(s) by the transaction's attestation hash
    const challenges = await this.challengePersistence.getByAttestationHash(attestationHash)
    if (challenges.length === 0) {
      throw new ChallengeNotFoundException({ debit: { transaction: { attestationHash } } })
    }

    // Update the status of all the challenges to status WAITING
    await Promise.all(
      challenges.map(({ chainId, settlementHash }) =>
        this.updateStatus(chainId, settlementHash, ChallengeStatus.WAITING)
      )
    )

    // Prove the attestation and bridge the proof to the debits chain
    await this.proveAttestationAndBridgeProof({ attestationHash })
  }

  /**
   * Handles the `ProtocolGuaranteeProven` event
   * @param attestationHash The attestation hash
   */
  async handleProtocolGuaranteeProven({ attestationHash }: { attestationHash: Hash }): Promise<void> {
    this.logger.log({ msg: 'handleProtocolGuaranteeProven', attestationHash })
    // DO NOTHING:
    // since `bridgeVerificationReceipt` is batch, we don't need to handle this event
    // Just useful to logging
  }

  ///////////////////////////////////////////////////////////////////////
  /////////////////////////// HELPERS ///////////////////////////////////
  ///////////////////////////////////////////////////////////////////////

  /**
   * Stores a challenge
   * @param challenge The challenge to store
   */
  async storeChallenge(challenge: OmitDBKeysRecursively<SafenetTransactionChallengeEntity>): Promise<void> {
    const entity = await this.challengePersistence.create(challenge)
    this.logger.log({ msg: 'storeChallenge', entity })
  }

  /**
   * Updates the status of a challenge
   * @param chainId The chain ID of the challenge
   * @param settlementHash The settlement hash of the challenge
   * @param status The status to update
   */
  async updateStatus(chainId: number, settlementHash: Hash, status: ChallengeStatus): Promise<void> {
    await this.challengePersistence.updateStatus(chainId, settlementHash, status)
  }

  /**
   * Gets the AttestationHandler domain separator
   * @returns The domain separator
   */
  async getDomainSeparator(): Promise<Hash> {
    return this.ethereumService.readContract({
      chainId: this.homeChain,
      address: this.attestationHandler.address,
      abi: SafenetAttestationHandlerAbi,
      method: 'getDomainSeparator',
      args: [BigInt(this.homeChain), this.attestationHandler.address]
    })
  }

  /**
   * Calculates the message fee for bridging with CCIP
   * @param originChainId The chain ID of the origin
   * @param destinationChainId The chain ID of the destination
   * @param data The data to bridge
   * @returns The message fee
   */
  async calculateMessageFee(originChainId: number, destinationChainId: number, data: Hex): Promise<bigint> {
    const messageFee = await this.ethereumService.readContract({
      chainId: originChainId,
      address: this.messageSender[originChainId].address,
      abi: MessageSenderAbi,
      method: 'getMessageFee',
      args: [BigInt(destinationChainId), this.messageReceiver[destinationChainId].address, data]
    })

    return messageFee
  }

  /**
   * Bridges the attestation to the homechain
   * @param chainId The chain ID of the attestation
   * @param attestationHash The attestation hash
   * @returns The transaction hash of the `sendAttestation` transaction
   */
  async bridgeAttestation({ chainId, attestationHash }: { chainId: number; attestationHash: Hash }): Promise<Hash> {
    this.logger.log({ msg: 'bridgeAttestation', chainId, attestationHash })

    // Calculate the data to pass to CCIP for bridging the attestation
    const messageFeeData = encodeAbiParameters(parseAbiParameters('address attestationHandler, bytes data'), [
      this.attestationHandler.address,
      encodeAbiParameters(parseAbiParameters('bytes32 attestationHash'), [attestationHash])
    ])

    // Calculate the fee (in ETH) to pass to CCIP for bridging the attestation
    const messageFee = await this.calculateMessageFee(chainId, this.homeChain, messageFeeData)
    this.logger.debug({ msg: 'bridgeAttestation - messageFee', messageFee, chainId, attestationHash })

    // Relay the transaction to bridge the attestation from spendchain to the homechain via CCIP
    const txHash = await this.relayerService.relaySafeTx({
      chainId,
      safeAddress: this.processorSafes[chainId],
      transactions: [
        {
          to: this.entrypoints[chainId].address,
          value: messageFee.toString(),
          data: encodeFunctionData({
            abi: EntryPointAbi,
            functionName: 'sendAttestation',
            args: [attestationHash]
          })
        }
      ],
      signerKey: this.processorPKey
    })
    this.logger.log({ msg: 'bridgeAttestation - txHash', txHash, chainId, attestationHash })

    return txHash
  }

  /**
   * Proves the attestation via the SafenetProtocolGuarantees contract
   * and bridges the proof (verification receipt) to the debits chain via CCIP
   * @param attestationHash The attestation hash
   * @returns The transaction hash of the transaction
   * @throws TransactionNotFoundException
   */
  async proveAttestationAndBridgeProof({ attestationHash }: { attestationHash: Hash }): Promise<Hash> {
    this.logger.log({ msg: 'proveAttestationAndBridgeProof', attestationHash })

    const tx = await this.transactionService.getTransactionByAttestationHash(attestationHash)
    const attestationTimestamp = BigInt(tx.fulfilledAt!.getTime()) / 1000n

    // Get the domain separator for the homechain
    const domainSeparator = await this.getDomainSeparator()

    // Map debits to the format expected by the SafenetProtocolGuarantees contract
    const debits = tx.debits.map((debit) => ({
      chainId: debit.chainId,
      safe: debit.safe,
      amount: debit.amount,
      feeBeneficiary: debit.feeBeneficiary,
      feeAmount: debit.feeAmount,
      token: debit.token,
      index: debit.index
    }))

    // Calculate the message fee for bridging the proof to the debits chain via CCIP
    let totalMessageFee = BigInt(0)
    for (const { chainId, settlementHash } of tx.debits) {
      // Calculate the data to pass to CCIP for bridging the attestation
      const messageFeeData = encodeAbiParameters(parseAbiParameters('address settlementEngine, bytes data'), [
        this.settlementEngines[chainId].address,
        encodeAbiParameters(parseAbiParameters('bytes32 settlementHash'), [settlementHash!])
      ])

      // Calculate the fee (in ETH) to pass to CCIP for bridging the proof
      const messageFee = await this.calculateMessageFee(this.homeChain, chainId, messageFeeData)
      totalMessageFee += messageFee
    }

    // Check if the processor-safe has enough ETH to pay for the message fee
    const balance = await this.ethereumService.getNativeBalance(this.homeChain, this.processorSafes[this.homeChain])
    if (balance < totalMessageFee) {
      throw new InsufficientETHBalanceError(
        this.homeChain,
        this.processorSafes[this.homeChain],
        balance,
        totalMessageFee
      )
    }

    // Relay the transaction to prove the attestation on homechain
    const txHash = await this.relayerService.relaySafeTx({
      chainId: this.homeChain,
      safeAddress: this.processorSafes[this.homeChain],
      transactions: [
        // SafenetProtocolGuarantees.prove(attestationHandle, data)
        {
          to: this.protocolGuarantees.address,
          value: '0',
          data: encodeFunctionData({
            abi: SafenetProtocolGuaranteesAbi,
            functionName: 'prove',
            args: [
              // Attestation handle
              {
                attestationHash,
                safe: tx.safe,
                attestationTimestamp
              },
              // Data
              encodeAbiParameters(
                parseAbiParameters([
                  'AttestationHeader memory attestationHeader, Spend[] memory spends, Debit[] memory debits',
                  ...AttestationHeaderStruct,
                  ...SpendStruct,
                  ...DebitStruct
                ]),
                [
                  {
                    domainSeparator,
                    chainId: BigInt(tx.chainId),
                    entryPoint: this.entrypoints[tx.chainId].address,
                    safe: tx.safe,
                    timestamp: attestationTimestamp,
                    safeTxHash: tx.safeTxHash,
                    liquidityProvider: tx.liquidityProvider,
                    spendsRoot: hashSpends(tx.spends),
                    debitsRoot: hashDebits(debits),
                    recordsRoot: hashRecords(
                      tx.records.map((record) => ({
                        kind: record.kind,
                        recorder: record.recorder,
                        data: record.data
                      }))
                    )
                  },
                  tx.spends,
                  debits.map((debit) => ({
                    ...debit,
                    // TODO: would be great to normalize chainId across Safenet (with a new type `ChainId: bigint` ?)
                    chainId: BigInt(debit.chainId)
                  }))
                ]
              )
            ]
          })
        },
        // SafenetAttestationHandler.bridgeVerificationReceipt(attestationV1)
        {
          to: this.attestationHandler.address,
          value: totalMessageFee.toString(),
          data: encodeFunctionData({
            abi: SafenetAttestationHandlerAbi,
            functionName: 'bridgeVerificationReceipt',
            args: [
              // AttestationV1
              {
                chainId: BigInt(tx.chainId),
                entryPoint: this.entrypoints[tx.chainId].address,
                safe: tx.safe,
                timestamp: attestationTimestamp,
                safeTxHash: tx.safeTxHash,
                liquidityProvider: tx.liquidityProvider,
                spends: tx.spends,
                debits: tx.debits.map((debit) => ({
                  ...debit,
                  chainId: BigInt(debit.chainId)
                })),
                records: tx.records
              }
            ]
          })
        }
      ],
      signerKey: this.processorPKey
    })
    this.logger.log({ msg: 'proveAttestationAndBridgeProof - txHash', txHash, attestationHash })

    return txHash
  }
}
