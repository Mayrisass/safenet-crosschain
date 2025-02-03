import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  SettlementStruct,
  Event,
  EthereumEventListenerService,
  SettlementHeaderStruct,
  EthereumService,
  DomainException
} from '@safe-global/safenet-nestjs-shared'
import { Address, Hash, parseAbi, parseAbiItem } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { DebitStatus } from '../persistence/entity/safenet-transaction-debit.entity'
import { PersistenceService } from '../persistence/persistence.service'
import {
  DebitNotFoundException,
  InvalidAmountError,
  InvalidDebitFeeBeneficiaryError,
  InvalidDebitFeeError,
  SafeAddressMismatchError,
  TransactionNotFoundException
} from './settlement.error'

export const SettlementEngineAbi = parseAbi([
  'event SettlementInitiated(bytes32 indexed settlementHash)',
  'event SettlementExecuted(bytes32 indexed settlementHash)',
  ...SettlementStruct,
  ...SettlementHeaderStruct
])

export const SafenetProtocolGuaranteesAbi = parseAbi([
  'function fees(uint256 chainId, address token) external view returns (address beneficiary, uint256 flat, uint256 ratio)'
])

@Injectable()
export class SettlementService implements OnModuleInit {
  private readonly logger = new Logger(SettlementService.name)

  private readonly chainIds: Array<number>
  private readonly homechain: number
  private readonly safenetProtocolGuarantees: SmartContractConfig
  private readonly settlementEngine: Record<number, SmartContractConfig & { collateral: bigint; delay: number }>
  private readonly tokens: Record<string, Record<number, Address>>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(PersistenceService)
    private readonly persistenceService: PersistenceService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService
  ) {
    this.chainIds = configService.getOrThrow<number[]>('chains')
    this.homechain = configService.getOrThrow<number>('home_chain')
    this.safenetProtocolGuarantees = configService.getOrThrow<SmartContractConfig>('safenet_protocol_guarantees')
    this.settlementEngine =
      configService.getOrThrow<Record<number, SmartContractConfig & { collateral: bigint; delay: number }>>(
        'settlement_engine'
      )
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
  }

  async onModuleInit() {
    // Register event listeners for Settlement events
    for (const chainId of this.chainIds) {
      this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_settlement_init',
        chainId,
        onEventCallback: this.onSettlementInitiated.bind(this),
        eventDefinition: {
          address: this.settlementEngine[chainId].address,
          event: parseAbiItem([...SettlementStruct, 'event SettlementInitiated(bytes32 indexed settlementHash)'])
        },
        options: {
          startBlock: this.settlementEngine[chainId].start_block
        }
      })
    }
  }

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
    const attestation = await this.persistenceService.getByAttestationHash(debit.transaction.attestationHash)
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
      chainId: this.homechain,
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
   * Handle the SettlementInit event
   * and mark the debit as INITIATED after the settlement tx is successfully initiated
   * @param event The event
   */
  async onSettlementInitiated(event: Event<typeof SettlementEngineAbi, 'SettlementInitiated'>) {
    this.logger.log({ msg: 'SettlementInitiated', event })

    const settlementChainId = event.chainId
    const settlementHash = event.args.settlementHash

    const { success, error } = await this.validateSettlement(settlementHash, settlementChainId)

    // The settlement initiated by the processor is valid
    if (success) {
      await this.persistenceService.updateDebitStatus(settlementHash, settlementChainId, DebitStatus.INITIATED, {
        txHash: event.transactionHash,
        at: new Date(Number(event.block.timestamp) * 1000)
      })
    } else {
      // The settlement initiated by the processor is invalid
      // Trigger a challenge
      this.logger.error({ msg: 'Invalid debit', error })
      throw error
    }
  }
}
