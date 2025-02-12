import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  EthereumService,
  DomainException,
  RelayerService,
  SafenetProtocolGuaranteesAbi,
  SettlementEngineAbi
} from '@safe-global/safenet-nestjs-shared'
import { Address, encodeFunctionData, Hash, Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'

import { SettlementEngineConfig, SmartContractConfig } from '../../libs/config/config.schema'
import {
  ChallengeStatus,
  SafenetTransactionChallengeEntity
} from '../persistence/entity/safenet-transaction-challenge.entity'
import { DebitStatus } from '../persistence/entity/safenet-transaction-debit.entity'
import { PersistenceService } from '../persistence/persistence.service'
import {
  DebitNotFoundException,
  InvalidAmountError,
  InvalidDebitFeeBeneficiaryError,
  InvalidDebitFeeError,
  SafeAddressMismatchError,
  TransactionNotFoundException,
  InsufficientFundsError
} from './settlement.error'

@Injectable()
export class SettlementService {
  private readonly logger = new Logger(SettlementService.name)

  private readonly chainIds: Array<number>
  private readonly homeChain: number
  private readonly validatorAccount: { privateKey: Hex; address: Address }
  private readonly safenetProtocolGuarantees: SmartContractConfig
  private readonly settlementEngine: Record<number, SettlementEngineConfig>
  private readonly tokens: Record<string, Record<number, Address>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(PersistenceService)
    private readonly persistenceService: PersistenceService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
    this.homeChain = configService.getOrThrow<number>('home_chain')
    const validatorPK = configService.getOrThrow<Hex>('validator.private_key')
    this.validatorAccount = {
      privateKey: validatorPK,
      address: privateKeyToAccount(validatorPK).address
    }
    this.safenetProtocolGuarantees = configService.getOrThrow<SmartContractConfig>('safenet_protocol_guarantees')
    this.settlementEngine = configService.getOrThrow<Record<number, SettlementEngineConfig>>('settlement_engine')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// HANDLERS ////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Handle the SettlementInitiated event and validate the settlement
   * - If the settlement is valid, mark the debit as INITIATED
   * - If the settlement is invalid, trigger a challenge
   * @param settlementChainId The settlement chain id
   * @param settlementHash The settlement hash
   * @param transactionHash The transaction hash
   * @param transactionDate The transaction date
   */
  async handleSettlementInitiated({
    settlementChainId,
    settlementHash,
    transactionHash,
    transactionDate
  }: {
    settlementChainId: number
    settlementHash: Hash
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    // Validate the settlement
    const { success, error } = await this.validateSettlement(settlementHash, settlementChainId)

    if (success) {
      // The settlement initiated by the processor is valid
      await this.persistenceService.updateDebitStatus(settlementHash, settlementChainId, DebitStatus.INITIATED, {
        txHash: transactionHash,
        at: transactionDate
      })
    } else {
      // The settlement initiated by the processor is invalid
      this.logger.log({ msg: 'Invalid debit - triggering challenge', error })
      const txHash = await this.triggerChallenge(settlementHash, settlementChainId)
      this.logger.log({ msg: 'Challenge triggered', settlementHash, settlementChainId, txHash })
    }
  }

  /**
   * Handle the SettlementChallenged event after the challenge tx is successfully initiated (see `triggerChallenge`)
   * @param settlementChainId The settlement chain id
   * @param settlementHash The settlement hash
   * @param challenger The challenger address
   * @param transactionHash The transaction hash
   * @param transactionDate The transaction date
   */
  async handleSettlementChallenged({
    settlementChainId,
    settlementHash,
    challenger,
    transactionHash,
    transactionDate
  }: {
    settlementChainId: number
    settlementHash: Hash
    challenger: Address
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    this.logger.log({
      msg: 'Debit challenged',
      settlementHash,
      settlementChainId,
      transactionHash,
      transactionDate,
      challenger
    })

    // Store the challenge
    // We store the challenge separately in case the debit does not exist within the attestation
    await this.persistenceService.storeChallenge({
      settlementHash,
      chainId: settlementChainId,
      challengedBy: challenger,
      challengedTxHash: transactionHash,
      challengedAt: transactionDate,
      status: ChallengeStatus.PENDING
    })

    // Update the debit status to CHALLENGED (only if the debit exists)
    const debit = await this.persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
    if (debit) {
      await this.persistenceService.updateDebitStatus(settlementHash, settlementChainId, DebitStatus.CHALLENGED, {
        txHash: transactionHash,
        at: transactionDate
      })
    }
  }

  /**
   * Handle the SettlementProven event and mark a debit as PROVEN and the challenge as INVALID
   * @param settlementChainId The settlement chain id
   * @param settlementHash The settlement hash
   * @param transactionHash The transaction hash
   * @param transactionDate The transaction date
   */
  async handleSettlementProven({
    settlementChainId,
    settlementHash,
    transactionHash,
    transactionDate
  }: {
    settlementChainId: number
    settlementHash: Hash
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    this.logger.log({
      msg: 'Debit proven',
      settlementHash,
      settlementChainId,
      transactionHash,
      transactionDate
    })

    // Update the challenge status to INVALID
    await this.persistenceService.updateChallengeStatus(settlementHash, settlementChainId, ChallengeStatus.INVALID)

    // Update the debit status to PROVEN
    await this.persistenceService.updateDebitStatus(settlementHash, settlementChainId, DebitStatus.PROVEN, {
      txHash: transactionHash,
      at: transactionDate
    })
  }

  /**
   * Handle the SettlementExecuted event and mark a debit as EXECUTED
   * @param settlementChainId The settlement chain id
   * @param settlementHash The settlement hash
   * @param transactionHash The transaction hash
   * @param transactionDate The transaction date
   */
  async handleSettlementExecuted({
    settlementChainId,
    settlementHash,
    transactionHash,
    transactionDate
  }: {
    settlementChainId: number
    settlementHash: Hash
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    this.logger.log({
      msg: 'Debit executed',
      settlementHash,
      settlementChainId,
      transactionHash,
      transactionDate
    })

    // Update the debit status to EXECUTED
    await this.persistenceService.updateDebitStatus(settlementHash, settlementChainId, DebitStatus.EXECUTED, {
      txHash: transactionHash,
      at: transactionDate
    })
  }

  /**
   * Handle the SettlementInvalidated event and mark a debit as INVALID and the challenge as VALID
   * @param settlementChainId The settlement chain id
   * @param settlementHash The settlement hash
   * @param transactionHash The transaction hash
   * @param transactionDate The transaction date
   */
  async handleSettlementInvalidated({
    settlementChainId,
    settlementHash,
    transactionHash,
    transactionDate
  }: {
    settlementChainId: number
    settlementHash: Hash
    transactionHash: Hash
    transactionDate: Date
  }): Promise<void> {
    this.logger.log({
      msg: 'Debit invalidated',
      settlementHash,
      settlementChainId,
      transactionHash,
      transactionDate
    })

    // Update the challenge status to VALID
    await this.persistenceService.updateChallengeStatus(settlementHash, settlementChainId, ChallengeStatus.VALID)

    // Update the debit status to INVALID (only if the debit exists)
    const debit = await this.persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
    if (debit) {
      await this.persistenceService.updateDebitStatus(settlementHash, settlementChainId, DebitStatus.INVALID, {
        txHash: transactionHash,
        at: transactionDate
      })
    }
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// UTILS ///////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Validate a settlement
   * @param settlementHash The settlement hash
   * @param settlementChainId The settlement chain id
   * @returns { success: boolean; error?: DomainException }
   * @throws DebitNotFoundException
   * @throws TransactionNotFoundException
   * @throws SafeAddressMismatchError
   * @throws InvalidAmountError
   * @throws InvalidDebitFeeError
   * @throws InvalidDebitFeeBeneficiaryError
   */
  private async validateSettlement(
    settlementHash: Hash,
    settlementChainId: number
  ): Promise<{ success: boolean; error?: DomainException }> {
    // Load the Debit by settlementHash
    const debit = await this.persistenceService.getDebitBySettlementHash(settlementHash, settlementChainId)
    if (!debit) {
      return {
        success: false,
        error: new DebitNotFoundException(settlementHash, settlementChainId)
      }
    }

    // Load the transaction by attestationHash
    const attestation = await this.persistenceService.getAttestationByAttestationHash(debit.transaction.attestationHash)
    if (!attestation) {
      return {
        success: false,
        error: new TransactionNotFoundException(debit.transaction.attestationHash)
      }
    }

    // Check account
    // Ensure the safe to debit is the same as the safe that spent
    if (debit.safe !== attestation.safe) {
      return {
        success: false,
        error: new SafeAddressMismatchError(debit.id, debit.settlementHash, debit.chainId, debit.safe, attestation.safe)
      }
    }

    // Check amount
    // Ensure the amount to debit is less than or equal to the total amount spent
    const totalAmountSpend = attestation
      .spends!.filter(({ token }) => token === debit.token)
      .reduce((acc, { amount }) => acc + amount, 0n)
    const totalAmountDebit = attestation
      .debits!.filter(({ token }) => token === debit.token)
      .reduce((acc, { amount }) => acc + amount, 0n)

    if (totalAmountDebit !== totalAmountSpend) {
      return {
        success: false,
        error: new InvalidAmountError(debit.id, debit.settlementHash, debit.chainId, totalAmountSpend, debit.amount)
      }
    }

    // Load fee config from Safenet Protocol Guarantees
    const [feeBeneficiary, flat, ratio] = await this.ethereumService.readContract({
      chainId: this.homeChain,
      address: this.safenetProtocolGuarantees.address,
      abi: SafenetProtocolGuaranteesAbi,
      method: 'fees',
      args: [BigInt(debit.chainId), this.tokens[debit.token][debit.chainId]]
    })
    const feeAmount = (debit.amount * ratio) / 100n + flat

    // Ensure the fee amount is correct according to the Safenet Protocol Guarantees
    if (debit.feeAmount !== feeAmount) {
      return {
        success: false,
        error: new InvalidDebitFeeError(debit.id, debit.settlementHash, debit.chainId, debit.feeAmount, feeAmount)
      }
    }

    // Check fee beneficiary
    // Ensure the fee beneficiary is correct according to the Safenet Protocol Guarantees
    if (debit.feeBeneficiary !== feeBeneficiary) {
      return {
        success: false,
        error: new InvalidDebitFeeBeneficiaryError(
          debit.id,
          debit.settlementHash,
          debit.chainId,
          debit.feeBeneficiary,
          feeBeneficiary
        )
      }
    }

    return { success: true }
  }

  /**
   * Trigger a challenge for a settlement
   * @param settlementHash The settlement hash
   * @param settlementChainId The settlement chain id
   * @returns The transaction hash
   * @throws InsufficientFundsError
   */
  private async triggerChallenge(settlementHash: Hash, settlementChainId: number): Promise<Hash> {
    // Check if enough eth to cover collateral and gas
    const collateral = this.settlementEngine[settlementChainId].collateral
    const currentBalance = await this.ethereumService.getNativeBalance(settlementChainId, this.validatorAccount.address)
    if (currentBalance < collateral) {
      throw new InsufficientFundsError(settlementChainId, this.validatorAccount.address, collateral, currentBalance)
    }

    // Send the challenge transaction
    const txHash = await this.relayerService.relayEthTx({
      chainId: settlementChainId,
      to: this.settlementEngine[settlementChainId].address,
      value: collateral,
      data: encodeFunctionData({
        abi: SettlementEngineAbi,
        functionName: 'challenge',
        args: [settlementHash]
      })
    })

    return txHash
  }

  /**
   * Find all challenges ready for finalization by chainId where
   * - the challenge is PENDING
   * - the challenge was triggered by the validator
   * - the challenge has passed the proof period
   * @returns List of challenges ready for finalization
   */
  async findAllChallengesReadyForFinalization(): Promise<SafenetTransactionChallengeEntity[]> {
    const results = await Promise.all(
      this.chainIds.map(async (chainId) =>
        this.persistenceService.getChallengesReadyForFinalization(
          chainId,
          this.validatorAccount.address,
          this.settlementEngine[chainId].proof_period
        )
      )
    )
    return results.flat()
  }

  /**
   * Finalize a challenge
   * @param request The challenge request (settlementHash, chainId)
   */
  async finalizeChallenge(challenge: SafenetTransactionChallengeEntity): Promise<Hash> {
    this.logger.debug({ msg: 'Finalizing challenge', challenge })

    const chainId = challenge.chainId
    const settlementHash = challenge.settlementHash

    // Send the finishChallenge transaction
    const txHash = await this.relayerService.relayEthTx({
      chainId,
      to: this.settlementEngine[chainId].address,
      value: 0n,
      data: encodeFunctionData({
        abi: SettlementEngineAbi,
        functionName: 'finishChallenge',
        args: [settlementHash]
      })
    })

    return txHash
  }
}
