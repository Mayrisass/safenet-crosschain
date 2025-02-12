import { Inject } from '@nestjs/common'
import { Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  EntryPointAbi,
  EthereumService,
  MessageSenderAbi,
  OmitDBKeysRecursively,
  RelayerService
} from '@safe-global/safenet-nestjs-shared'
import { SmartContractConfig } from 'src/libs/config/config.schema'
import { Address, encodeAbiParameters, encodeFunctionData, Hash, Hex, parseAbiParameters } from 'viem'

import { ChallengePersistence } from '../persistence/challenge.persistence'
import {
  ChallengeStatus,
  SafenetTransactionChallengeEntity
} from '../persistence/entity/safenet-transaction-challenge.entity'
import { ChallengeNotFoundException, TransactionNotFoundException } from '../persistence/persistence.error'
import { TransactionService } from '../transaction/transaction.service'

@Injectable()
export class ChallengeService {
  private readonly logger = new Logger(ChallengeService.name)

  private readonly homeChain: number
  private readonly processorSafes: Record<number, Address>
  private readonly processorPKey: Hex
  private readonly attestationHandler: SmartContractConfig
  private readonly entrypoints: Record<number, SmartContractConfig>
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
    this.entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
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
    await Promise.all(challenges.map(({ id }) => this.challengePersistence.updateStatus(id, ChallengeStatus.WAITING)))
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
    const messageFee = await this.ethereumService.readContract({
      chainId,
      address: this.messageSender[chainId].address,
      abi: MessageSenderAbi,
      method: 'getMessageFee',
      args: [BigInt(this.homeChain), this.messageReceiver[this.homeChain].address, messageFeeData]
    })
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
}
