import { Inject, Injectable, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import {
  EthereumERC20Service,
  SafeTransactionService,
  hashSettlement,
  RelayerService,
  EthereumService,
  Safe,
  Debit,
  Spend,
  SafeService,
  Record as SafenetRecord,
  DomainException
} from '@safe-global/safenet-nestjs-shared'
import { SafeMultisigTransactionResponse } from '@safe-global/types-kit'
import { Address, getAddress, Hash, Hex, slice, toEventHash, zeroAddress } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { AllowanceDTO } from '../allowance/dto/allowance.dto'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { SafeNotFoundException, TransactionNotFoundException } from '../persistence/persistence.error'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SimulationService } from '../simulation/simulation.service'
import { ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { mapSimulationResult, SimulationResultDTO } from './dto/simulation.dto'
import { mapTransactionDetails, TransactionDetailsDTO } from './dto/transaction-details.dto'
import {
  EventAlreadyProcessedError,
  InvalidSafenetTransactionError,
  LPInsufficientBalanceError,
  SkipExecutionConfirmationMissingError,
  TransactionAlreadyProcessedError
} from './transaction.error'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import {
  encodeSafenetTransaction,
  overrideSafeForSimulation,
  checkDelegateCall,
  checkForbiddenCall
} from './transaction.utils'

@Injectable()
export class TransactionService {
  private readonly logger: Logger = new Logger(TransactionService.name)

  private readonly processorSafes: Record<number, Address>
  private readonly liquidityProvidersPools: Record<number, Address>
  private readonly liquidityProvidersCap: number
  private readonly entrypoints: Record<number, SmartContractConfig>
  private readonly settlementEngines: Record<number, SmartContractConfig>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly trustedContracts: Array<Address>
  private readonly processorPKey: Hex

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(TransactionMultisigTxParser)
    private readonly transactionMultisigTxParser: TransactionMultisigTxParser,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(TransactionPersistence)
    private readonly transactionPersistence: TransactionPersistence,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence,
    @Inject(AccountService)
    private readonly accountService: AccountService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService,
    @Inject(SimulationService)
    private readonly simulationService: SimulationService,
    @Inject(AllowanceService)
    private readonly allowanceService: AllowanceService
  ) {
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.liquidityProvidersPools = configService.getOrThrow<Record<number, Address>>('liquidity_providers.pools')
    this.liquidityProvidersCap = configService.getOrThrow<number>('liquidity_providers.cap')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    this.settlementEngines = configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')
    this.trustedContracts = configService.getOrThrow<Array<Address>>('trusted_contracts')
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// HANDLERS ////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Execute a Safenet transaction.
   * TODO: add more information
   * @param request ExecTransactionDTO
   * @param options {dryRun: boolean}
   * @returns SafenetTransactionEntity or SimulationResultDTO depending on the dryRun option
   * @throws SafeNotFoundException - If the Safe is not found or not Safenet-enabled on the spend chain
   * @throws SkipExecutionConfirmationMissingError - If the transaction does not have the required number of confirmations
   * @throws FundsSourceNotFoundError - If the Safe doesn't have enough funds on other chains to cover the spends
   * @throws DelegateCalldError - If the transaction is a delegate call to an untrusted contract
   * @throws InvalidTransactionError - If the transaction is invalid
   * @throws ProcessorInsufficientBalanceError - If the Liquidity Pool doesn't have enough balance to cover the spends
   */
  async execSafenetTransaction(
    request: ExecTransactionRequestDTO,
    options: { dryRun?: boolean } = { dryRun: false }
  ): Promise<SimulationResultDTO | SafenetTransactionEntity> {
    this.logger.log({ msg: 'execSafenetTransaction', request })

    if (await this.transactionPersistence.getBySafeTxHash(request.chainId, request.safeTxHash)) {
      throw new TransactionAlreadyProcessedError(request.chainId, request.safeTxHash)
    }

    // Get Safenet account (check if the Safe is Safenet-enabled on the spend chain)
    const account = await this.accountService.getAccountByHandle(request.safe)
    if (!account.safes.find((safe) => safe.chainId === request.chainId)) {
      // Throw an error if the Safe is not found or not Safenet-enabled on the spend chain
      throw new SafeNotFoundException(request.safe, request.chainId)
    }

    // Fetch the multisig transaction from the transactions-service
    const multisigTx = await this.safeTransactionService.getMultisigTransaction(request.chainId, request.safeTxHash)
    const hasRequiredConfirmations = (multisigTx.confirmations ?? []).length >= multisigTx.confirmationsRequired
    if (!hasRequiredConfirmations && !options.dryRun) {
      // skip execution if the transaction does not have the required number of confirmations
      throw new SkipExecutionConfirmationMissingError(request)
    }

    // Load the Safe info
    const safe = await this.safeTransactionService.loadSafe({
      chainId: request.chainId,
      safeAddress: request.safe
    })

    try {
      // Parse the multisig transaction to extract the spends and debits from the multisig transaction data
      // For non-supported tokens, or non-financial transaction, it will return {debits: [], spends: []}
      const { debits, spends } = await this.transactionMultisigTxParser.parse({
        safe: request.safe,
        chainId: request.chainId,
        tx: multisigTx
      })
      const records = [] // Leave empty for now

      // Determine if the transaction requires provisioning via Safenet
      const withProvisionning = spends.length > 0

      // Determine the liquidity provider
      const liquidityProvider = withProvisionning ? this.liquidityProvidersPools[request.chainId] : zeroAddress

      // Simulate the transaction with or without provisioning
      const simulationResult = await this.simulateTransaction({
        safe,
        multisigTx,
        spends,
        debits,
        records,
        liquidityProvider
      })

      // Check the transaction
      await this.validateTransaction({ safe, multisigTx, simulationResult })

      // Return the simulation result if dryRun is true
      if (options.dryRun) {
        return simulationResult
      }

      //////////////////////////////////////////////////////////////
      /////////////////////////// EXECUTION ////////////////////////
      //////////////////////////////////////////////////////////////

      // Capture the allowances from the simulation result
      await this.captureAllowances({ safe, simulationResult, spends })

      // If there are spends, check if the Liquidity Pool has enough balance to cover the spends
      // Note: this should be already covered by the simulation
      if (withProvisionning) {
        const tokenSpendChain = this.tokens[spends[0].token][request.chainId]

        // Check balance of the Liquidity Pool to cover the spends
        const lpBalance = await this.ethereumERC20Service.getBalance({
          chainId: request.chainId,
          token: tokenSpendChain,
          account: liquidityProvider
        })
        // Maximum transaction volume is capped at the Liquidity Pool balance * the cap percentage
        const lpBalanceCapped = (lpBalance * BigInt(this.liquidityProvidersCap * 100)) / BigInt(100)
        if (lpBalanceCapped < spends[0].amount) {
          throw new LPInsufficientBalanceError(
            tokenSpendChain,
            request.chainId,
            lpBalance,
            this.liquidityProvidersCap,
            spends[0].amount
          )
        }
      }

      // Relay the transaction
      // Note: The transaction is relayed to the EntryPoint through the Processor Safe (owner of EntryPoint)
      const txHash = await this.relayerService.relaySafeTx({
        chainId: request.chainId,
        safeAddress: this.processorSafes[request.chainId],
        transactions: [
          {
            to: this.entrypoints[request.chainId].address,
            value: '0',
            data: encodeSafenetTransaction({
              chainId: request.chainId,
              multisigTx,
              spends,
              debits,
              records,
              liquidityProvider,
              tokens: this.tokens
            })
          }
        ],
        signerKey: this.processorPKey
      })

      // Log the safenet transaction in DB
      const tx = await this.transactionPersistence.store({
        chainId: request.chainId,
        safe: request.safe,
        liquidityProvider,
        safeTx: {
          safe: request.safe,
          chainId: request.chainId,
          safeTxHash: multisigTx.safeTxHash as Hash,
          value: BigInt(multisigTx.value),
          to: multisigTx.to,
          data: (multisigTx.data ?? '0x') as Hex,
          operation: multisigTx.operation === 0 ? '0' : '1',
          safeTxGas: BigInt(multisigTx.safeTxGas),
          baseGas: BigInt(multisigTx.baseGas),
          gasPrice: BigInt(multisigTx.gasPrice),
          gasToken: multisigTx.gasToken,
          refundReceiver: multisigTx.refundReceiver as Address,
          signatures: SafeService.encodeSafeSignatureBytesFromConfirmations(multisigTx.confirmations || []),
          dataDecoded: multisigTx.dataDecoded
        },
        debits,
        spends,
        records,
        status: 'SUBMITTED',
        fulfillmentTxHash: txHash
      })
      this.logger.log({ msg: 'Safenet transaction successfully recorded as SUBMITTED', request, tx })

      return tx
    } catch (error) {
      this.logger.error({ msg: 'Error processing Safenet transaction', error, request, multisigTx })

      // If the error is not a DomainException, rethrow it to be retried as part of the BullMQ retry strategy
      if (!(error instanceof DomainException)) {
        throw error
      }

      // Otherwise, log the safenet transaction in DB as FAILED and mark the job as completed
      // Log the safenet transaction in DB
      const tx = await this.transactionPersistence.store({
        chainId: request.chainId,
        safe: request.safe,
        liquidityProvider: zeroAddress,
        safeTx: {
          safe: request.safe,
          chainId: request.chainId,
          safeTxHash: multisigTx.safeTxHash as Hash,
          value: BigInt(multisigTx.value),
          to: multisigTx.to,
          data: (multisigTx.data ?? '0x') as Hex,
          operation: multisigTx.operation === 0 ? '0' : '1',
          safeTxGas: BigInt(multisigTx.safeTxGas),
          baseGas: BigInt(multisigTx.baseGas),
          gasPrice: BigInt(multisigTx.gasPrice),
          gasToken: multisigTx.gasToken,
          refundReceiver: multisigTx.refundReceiver as Address,
          signatures: SafeService.encodeSafeSignatureBytesFromConfirmations(multisigTx.confirmations || []),
          dataDecoded: multisigTx.dataDecoded
        },
        debits: [],
        spends: [],
        records: [],
        status: 'FAILED'
      })
      this.logger.log({ msg: 'Safenet transaction successfully recorded as FAILED', request, tx })

      return tx
    }
  }

  /**
   * Callback on Safenet attestation event received
   * This event is triggered by the EntryPoint when a Safenet transaction is executed
   * Mark the transaction as executed in the DB and store pre-computed settlement hashes
   * @param chainId The chain ID of the transaction
   * @param safeTxHash The safe-tx-hash of the transaction
   * @param attestationHash The attestation hash of the transaction
   * @param fulfilledAt The date and time the transaction was fulfilled
   * @throws TransactionNotFoundException
   * @throws EventAlreadyProcessedError
   */
  async handleSafenetAttestation({
    chainId,
    safeTxHash,
    attestationHash,
    fulfilledAt
  }: {
    chainId: number
    safeTxHash: Hash
    attestationHash: Hash
    fulfilledAt: Date
  }) {
    const safenetTx = await this.transactionPersistence.getBySafeTxHash(chainId, safeTxHash)
    if (!safenetTx) {
      throw new TransactionNotFoundException({ chainId, safeTx: { safeTxHash } })
    }
    if (safenetTx.status !== 'SUBMITTED') {
      throw new EventAlreadyProcessedError(chainId, safeTxHash)
    }

    // Mark the transaction as EXECUTED
    await this.transactionPersistence.markAsExecuted(safenetTx.id, attestationHash, fulfilledAt)

    // Mark the debits as READY for settlement
    await this.settlementPersistence.markAsReady(safenetTx.id)

    // Pre-compute the settlementHashes and store them
    if (safenetTx.debits?.length) {
      await Promise.all(
        safenetTx.debits?.map((debit) =>
          this.settlementPersistence.addSettlementHash(
            debit.id,
            hashSettlement({
              chainId: debit.chainId,
              settlementEngineAddress: this.settlementEngines[debit.chainId].address,
              settlement: {
                attestationHash,
                attestationTimestamp: BigInt(fulfilledAt.getTime()) / 1000n,
                debitIndex: BigInt(debit.index),
                debit: {
                  amount: debit.amount,
                  chainId: debit.chainId,
                  feeAmount: debit.feeAmount,
                  feeBeneficiary: debit.feeBeneficiary,
                  index: debit.index,
                  safe: safenetTx.safe,
                  token: this.tokens[debit.token][debit.chainId]
                },
                liquidityProvider: safenetTx.liquidityProvider
              }
            })
          )
        )
      )
    }
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// UTILS ///////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Capture the allowances from the simulation result
   * to prevent double spending risk `AllowanceEventsListener` does not catch the allowance on time
   * @param chainId The chain ID of the transaction
   * @param safe The address of the Safe
   * @param simulationResult The simulation result
   * @param spends The spends of the transaction
   */
  async captureAllowances({
    safe,
    simulationResult,
    spends
  }: {
    safe: Safe
    simulationResult: SimulationResultDTO
    spends: Spend[]
  }): Promise<void> {
    const allowances: AllowanceDTO[] = []
    for (const log of simulationResult.transaction.logs) {
      for (const spend of spends) {
        const token = log.raw.address as Address
        if (
          token === this.tokens[spend.token][safe.chainId] &&
          log.raw.topics[0] === toEventHash('event Approval(address,address,uint256)')
        ) {
          const owner = getAddress(slice(log.raw.topics[1] as Hex, 12))
          const spender = getAddress(slice(log.raw.topics[2] as Hex, 12))
          if (owner === safe.address) {
            allowances.push({
              chainId: safe.chainId,
              token,
              safe: safe.address,
              spender
            })
          }
        }
      }
    }

    // Save the allowances found
    if (allowances.length > 0) {
      await this.allowanceService.saveAllowanceSpender(allowances)
    }
  }

  /**
   * Simulate a Safenet transaction
   * @param safe Safe
   * @param multisigTx SafeMultisigTransactionResponse
   * @param spends Spend[]
   * @param debits Debit[]
   * @param liquidityProvider Address
   * @param records SafenetRecord[]
   * @returns SimulationResultDTO
   */
  async simulateTransaction({
    safe,
    multisigTx,
    spends,
    debits,
    records,
    liquidityProvider
  }: {
    safe: Safe
    multisigTx: SafeMultisigTransactionResponse
    spends: Spend[]
    debits: Debit[]
    records: SafenetRecord[]
    liquidityProvider: Address
  }): Promise<SimulationResultDTO> {
    const chainId = safe.chainId
    const latestBlock = await this.ethereumService.getBlock(chainId)

    const { overrides, ownerSignature } = overrideSafeForSimulation(safe, multisigTx)

    const simulationResult = await this.simulationService.simulateTransaction({
      to: this.entrypoints[chainId].address,
      input: encodeSafenetTransaction({
        chainId,
        multisigTx,
        spends,
        debits,
        records,
        liquidityProvider,
        tokens: this.tokens,
        overrideSignature: ownerSignature.staticPart() as Hex
      }),
      from: this.processorSafes[chainId], // Pretend that the processor Safe sends the simulation,
      gas: Number(latestBlock.gasLimit),
      gas_price: '0',
      network_id: chainId.toString(),
      state_objects: overrides,
      save: true,
      save_if_fails: true
    })

    return mapSimulationResult(simulationResult)
  }

  /**
   * Validate a Safenet transaction
   * and ensure the transaction is valid from the Processor/LP perspective
   * @param safe Safe
   * @param multisigTx SafeMultisigTransactionResponse
   * @param simulationResult SimulationResultDTO
   * @throws InvalidSafenetTransactionError
   */
  async validateTransaction({
    safe,
    multisigTx,
    simulationResult
  }: {
    safe: Safe
    multisigTx: SafeMultisigTransactionResponse
    simulationResult: SimulationResultDTO
  }): Promise<void> {
    if (!simulationResult.simulation.status) {
      throw new InvalidSafenetTransactionError(safe.chainId, multisigTx.safeTxHash, 'Transaction failed simulation', {
        simulationId: simulationResult.simulation.id
      })
    }

    // Check if the delegate call targets a trusted contract
    checkDelegateCall(safe.chainId, multisigTx, this.trustedContracts)

    // Check if the transaction is trying to enable a module, set a guard or a fallback handler
    checkForbiddenCall(safe.chainId, multisigTx.safeTxHash as Hash, multisigTx.data as Hex)
  }

  /**
   * Get a transaction by its safe-tx-hash
   * @param chainId The chain ID of the transaction
   * @param safeTxHash The safe-tx-hash of the transaction
   * @returns The transaction details
   */
  async getTransactionByHash(chainId: number, safeTxHash: Hash): Promise<TransactionDetailsDTO> {
    const transaction = await this.transactionPersistence.getBySafeTxHash(chainId, safeTxHash)
    if (!transaction) {
      throw new TransactionNotFoundException({ chainId, safeTx: { safeTxHash } })
    }
    return mapTransactionDetails(transaction, this.tokens)
  }

  /**
   * Get a transaction by its settlement execution tx-hash
   * @param chainId The chain ID of the transaction
   * @param settlementTxHash The settlement execution tx-hash of the transaction
   * @returns The transaction details
   */
  async getTransactionBySettlementTxHash(chainId: number, settlementTxHash: Hash): Promise<TransactionDetailsDTO> {
    return this.settlementPersistence
      .getByExecutionTxHash(chainId, settlementTxHash)
      .then((settlement) => this.transactionPersistence.getById(settlement.transaction.id))
      .then((tx) => mapTransactionDetails(tx, this.tokens))
  }

  /**
   * Get a transaction by its attestation hash
   * @param attestationHash The attestation hash of the transaction
   * @returns The transaction details
   */
  async getTransactionByAttestationHash(attestationHash: Hash): Promise<TransactionDetailsDTO> {
    const tx = await this.transactionPersistence.getByAttestationHash(attestationHash)
    return mapTransactionDetails(tx, this.tokens)
  }
}
