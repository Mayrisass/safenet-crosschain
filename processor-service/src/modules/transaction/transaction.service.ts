import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { generatePreValidatedSignature } from '@safe-global/protocol-kit/dist/src/utils'
import {
  AttestationV1Struct,
  EthereumERC20Service,
  EthereumEventListenerService,
  SafeService,
  SafeTransactionService,
  Event,
  QueueManager,
  hashSettlement,
  RelayerService,
  EthereumService,
  EntryPointAbi
} from '@safe-global/safenet-nestjs-shared'
import { Job, Queue } from 'bullmq'
import { Address, encodeFunctionData, Hash, Hex, parseAbiItem } from 'viem'

import { SmartContractConfig } from '../../libs/config/config.schema'
import { AccountService } from '../account/account.service'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { SafeNotFoundException } from '../persistence/persistence.error'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SimulationService } from '../simulation/simulation.service'
import { StateObject } from '../simulation/simulation.types'
import { generateOverrides } from '../simulation/simulation.util'
import { ExecTransactionDTO, ExecTransactionRequestDTO } from './dto/exectransaction.dto'
import { mapSimulationResult, SimulationResultDTO } from './dto/simulation.dto'
import { mapTransactionDetails, TransactionDetailsDTO } from './dto/transaction-details.dto'
import { GuaranteeCheck } from './guarantee/guarantee.check'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import {
  EventAlreadyProcessedError,
  ProcessorInsufficientBalanceError,
  SkipExecutionConfirmationMissingError
} from './transaction.error'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'

@Injectable()
export class TransactionService implements OnModuleInit {
  private readonly logger: Logger = new Logger(TransactionService.name)

  private readonly chainIds: Array<number>
  private readonly processorSafes: Record<number, Address>
  private readonly entrypoints: Record<number, SmartContractConfig>
  private readonly settlementEngines: Record<number, SmartContractConfig>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex
  private readonly guaranteesCheckServices = new Map<string, GuaranteeCheck>()
  private queue!: Queue<ExecTransactionRequestDTO, SafenetTransactionEntity>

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
    @Inject(QueueManager)
    private readonly queueManager: QueueManager,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService,
    @Inject(NoContractRecipientGuaranteeCheck)
    noContractRecipientGuaranteeCheck: NoContractRecipientGuaranteeCheck,
    @Inject(NoDelegateCallGuaranteeCheck)
    noDelegateCallGuaranteeCheck: NoDelegateCallGuaranteeCheck,
    @Inject(RecipientSignatureGuaranteeCheck)
    recipientSignatureGuaranteeCheck: RecipientSignatureGuaranteeCheck,
    @Inject(SimulationService)
    private readonly simulationService: SimulationService
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.entrypoints = configService.getOrThrow<Record<number, SmartContractConfig>>('entrypoints')
    this.processorSafes = configService.getOrThrow<Record<number, Address>>('processors.safes')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    this.settlementEngines = configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')

    // Configure Guarantees Check Services
    this.guaranteesCheckServices.set(noContractRecipientGuaranteeCheck.id, noContractRecipientGuaranteeCheck)
    this.guaranteesCheckServices.set(noDelegateCallGuaranteeCheck.id, noDelegateCallGuaranteeCheck)
    this.guaranteesCheckServices.set(recipientSignatureGuaranteeCheck.id, recipientSignatureGuaranteeCheck)
  }

  async onModuleInit() {
    // Register queue to execute Safenet transactions
    this.queue = await this.queueManager.registerQueue<ExecTransactionRequestDTO, SafenetTransactionEntity>({
      queueName: 'safenet_transaction_queue',
      executor: this.execSafenetTransaction.bind(this),
      config: {
        worker: {
          concurrency: 1
        }
      }
    })
    // Register event listener for Safenet attestation
    for (const chainId of this.chainIds) {
      this.ethereumEventListenerService.registerEventListener({
        jobName: 'safenet_attestation',
        chainId,
        onEventCallback: this.onSafenetAttestation.bind(this),
        eventDefinition: {
          address: this.entrypoints[chainId].address,
          event: parseAbiItem([
            ...AttestationV1Struct,
            'event SafenetAttestation(bytes32 indexed attestationHash, AttestationV1 attestation)'
          ])
        },
        options: {
          startBlock: this.entrypoints[chainId].start_block
        }
      })
    }
  }

  /**
   * Callback on Safenet attestation event received
   * This event is triggered by the EntryPoint when a Safenet transaction is executed
   * Mark the transaction as executed in the DB
   * @param event The event
   * @throws TransactionNotFoundException
   * @throws EventAlreadyProcessedError
   */
  async onSafenetAttestation(event: Event<typeof EntryPointAbi, 'SafenetAttestation'>) {
    this.logger.log({ msg: 'onSafenetAttestation', event })

    const chainId = event.chainId
    const safeTxHash = event.args.attestation.safeTxHash
    const attestationHash = event.args.attestationHash
    const fulfilledAt = new Date(Number(event.args.attestation.timestamp) * 1000)

    const safenetTx = await this.transactionPersistence.getBySafeTxHash(chainId, safeTxHash)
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
                attestationTimestamp: event.args.attestation.timestamp,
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

  async simulateSafenetAction(transaction: ExecTransactionRequestDTO): Promise<SimulationResultDTO> {
    const multisigTx = await this.safeTransactionService.getMultisigTransaction(
      transaction.chainId,
      transaction.safeTxHash
    )
    const preparedTx = await this.parseSafenetTransactionRequest(transaction, multisigTx)
    const safeInfo = await this.safeTransactionService.loadSafe({
      chainId: transaction.chainId,
      safeAddress: transaction.safe
    })

    const latestBlock = await this.ethereumService.getBlock(transaction.chainId)

    // For now we always override the nonce, threshold and add a on-chain signature such that we can use the pre-validated sig
    const owner = safeInfo.owners[0]
    const overrides: Record<string, StateObject> = {
      [transaction.safe]: {
        storage: generateOverrides({
          threshold: 1,
          nonce: multisigTx.nonce,
          approvedHashes: [
            {
              owner,
              safeTxHash: transaction.safeTxHash
            }
          ]
        })
      }
    }
    const ownerSignature = generatePreValidatedSignature(owner)

    const simulationResult = await this.simulationService.simulateTransaction({
      to: this.entrypoints[preparedTx.chainId].address,
      input: encodeFunctionData({
        abi: EntryPointAbi,
        functionName: 'executeSafenetAction',
        args: [
          {
            safe: preparedTx.safe,
            to: preparedTx.safeTx.to,
            value: preparedTx.safeTx.value,
            data: preparedTx.safeTx.data,
            baseGas: preparedTx.safeTx.baseGas,
            gasPrice: preparedTx.safeTx.gasPrice,
            gasToken: preparedTx.safeTx.gasToken,
            operation: Number(preparedTx.safeTx.operation),
            refundReceiver: preparedTx.safeTx.refundReceiver,
            safeTxGas: preparedTx.safeTx.safeTxGas,
            signatures: ownerSignature.staticPart() as Hex
          },
          preparedTx.spends.map((spend) => ({
            ...spend,
            token: this.tokens[spend.token][transaction.chainId]
          })),
          preparedTx.debits.map((debit) => ({
            ...debit,
            chainId: BigInt(debit.chainId),
            token: this.tokens[debit.token][debit.chainId]
          })),
          [], // TODO: figure out records
          this.processorSafes[transaction.chainId] // liquidity provider
        ]
      }),
      from: this.processorSafes[transaction.chainId], // Pretend that the processor Safe sends the simulation,
      gas: Number(latestBlock.gasLimit),
      gas_price: '0',
      network_id: transaction.chainId.toString(),
      state_objects: overrides,
      save: true,
      save_if_fails: true
    })

    return mapSimulationResult(simulationResult)
  }

  /**
   * Add a request for Safenet transaction task to the queue
   * @param request ExecTransactionRequestDTO
   * @returns Job
   */
  async addTransactionToExecutionQueue(
    request: ExecTransactionRequestDTO
  ): Promise<Job<ExecTransactionRequestDTO, SafenetTransactionEntity>> {
    const job = await this.queue.add('safenet_transaction_execution', request)
    return job
  }

  /**
   * Parses a Safenet transaction request and transforms it into a `ExecTransactionDTO`
   * This involves computing required spends and debits.
   *
   * @param request Request for Safenet tranasction
   * @param multisigTx The Safe Transaction returned by the transaction service
   * @returns ExecTransactionDTO
   */
  private async parseSafenetTransactionRequest(
    request: ExecTransactionRequestDTO,
    multisigTx: Awaited<ReturnType<SafeTransactionService['getMultisigTransaction']>>
  ): Promise<ExecTransactionDTO> {
    // Get Safenet account
    const account = await this.accountService.getAccountByHandle(request.safe)
    if (!account.safes.find((safe) => safe.chainId === request.chainId)) {
      // Throw an error if safenet is not enabled on the spend chain
      throw new SafeNotFoundException(request.safe, request.chainId)
    }

    // Parse the multisig transaction to get the spends and debits
    const { debits, spends } = await this.transactionMultisigTxParser.parse({
      safe: request.safe,
      chainId: request.chainId,
      tx: multisigTx
    })
    debits.forEach(({ chainId }) => {
      if (!account.safes.find((safe) => safe.chainId === chainId)) {
        // Throw an error if safenet is not enabled on the debit chain
        throw new SafeNotFoundException(request.safe, chainId)
      }
    })

    // Prepare full transient data
    return {
      safe: request.safe,
      chainId: request.chainId,
      liquidityProvider: this.processorSafes[request.chainId],
      status: undefined,
      fulfillmentTxHash: undefined,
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
      records: []
    }
  }

  /**
   * Execute a Safenet transaction.
   * This method is executed asynchronously by a worker
   * @param request ExecTransactionDTO
   * @param options {nonceIncrement: number} Increment to apply to the processor-safe nonce
   * @returns SafenetTransactionEntity
   * @throws ProcessorInsufficientBalanceError
   * @throws NoGuardError
   * @throws InsufficientAllowanceError
   * @throws InvalidGuaranteeIdError
   */
  async execSafenetTransaction(
    request: ExecTransactionRequestDTO,
    options: { nonceIncrement?: number } = { nonceIncrement: 0 }
  ): Promise<SafenetTransactionEntity> {
    // Fetch the multisig transaction from the transactions-service
    const multisigTx = await this.safeTransactionService.getMultisigTransaction(request.chainId, request.safeTxHash)
    const hasRequiredConfirmations = (multisigTx.confirmations ?? []).length >= multisigTx.confirmationsRequired
    if (!hasRequiredConfirmations) {
      // skip execution if the transaction does not have the required number of confirmations
      throw new SkipExecutionConfirmationMissingError(request)
    }
    this.logger.log({ msg: 'execSafenetTransaction', request })
    const execTransactionData = await this.parseSafenetTransactionRequest(request, multisigTx)

    // Run guarantee/security checks
    // TODO: Uncomment this when the guarantee checks are implemented
    // const result = await this.runGuaranteeChecks(execTransactionData)
    // if (result.hasError || result.hasPending) {
    //   throw new SkipExecutionError(result)
    // }

    //////////////////////////////////////////////////////////////
    // If there is no funds requested or the token is not supported,
    // we don't need to prefund the transaction and can directly relay the transaction
    //////////////////////////////////////////////////////////////
    if (execTransactionData.spends.length === 0) {
      const hash = await this.relayerService.relayEthTx({
        chainId: request.chainId,
        to: request.safe,
        value: BigInt(0),
        data: SafeService.encodeSafeExecTransaction({
          to: execTransactionData.safeTx.to,
          value: execTransactionData.safeTx.value,
          data: execTransactionData.safeTx.data,
          operation: parseInt(execTransactionData.safeTx.operation),
          safeTxGas: execTransactionData.safeTx.safeTxGas,
          baseGas: execTransactionData.safeTx.baseGas,
          gasPrice: execTransactionData.safeTx.gasPrice,
          gasToken: execTransactionData.safeTx.gasToken,
          refundReceiver: execTransactionData.safeTx.refundReceiver,
          signatures: execTransactionData.safeTx.signatures
        })
      })

      // Log the safenet transaction in DB
      const tx = await this.transactionPersistence.store({
        ...execTransactionData,
        status: 'SUBMITTED',
        fulfillmentTxHash: hash
      })

      return tx
    }

    //////////////////////////////////////////////////////////////
    // Otherwise prepare Safenet transaction with settlement
    //////////////////////////////////////////////////////////////
    const token = execTransactionData.debits[0].token
    const tokenDestAddress = this.tokens[token][request.chainId]

    const execSafenetActionArgs = {
      safeTx: {
        safe: request.safe,
        to: execTransactionData.safeTx.to,
        value: execTransactionData.safeTx.value,
        data: execTransactionData.safeTx.data,
        operation: parseInt(execTransactionData.safeTx.operation),
        safeTxGas: execTransactionData.safeTx.safeTxGas,
        baseGas: execTransactionData.safeTx.baseGas,
        gasPrice: execTransactionData.safeTx.gasPrice,
        gasToken: execTransactionData.safeTx.gasToken,
        refundReceiver: execTransactionData.safeTx.refundReceiver,
        signatures: execTransactionData.safeTx.signatures
      },
      spends: execTransactionData.spends.map((spend) => ({
        ...spend,
        token: tokenDestAddress
      })),
      debits: execTransactionData.debits.map((debit) => ({
        ...debit,
        safe: request.safe,
        token: this.tokens[token][debit.chainId],
        chainId: BigInt(debit.chainId)
      })),
      records: [],
      liquidityProvider: this.processorSafes[request.chainId]
    }

    // Check balance of the processor-safe (liquidity pool)
    const liquidityPoolBalance = await this.ethereumERC20Service.getBalance({
      chainId: request.chainId,
      token: tokenDestAddress,
      account: execSafenetActionArgs.liquidityProvider
    })
    if (liquidityPoolBalance < execTransactionData.spends[0].amount) {
      throw new ProcessorInsufficientBalanceError(tokenDestAddress, request.chainId)
    }

    // Relay the transaction
    // Note: The transaction is relayed to the EntryPoint through the Processor Safe (owner of EntryPoint)
    const hash = await this.relayerService.relaySafeTx({
      chainId: request.chainId,
      safeAddress: this.processorSafes[request.chainId],
      transactions: [
        {
          to: this.entrypoints[request.chainId].address,
          value: '0',
          data: encodeFunctionData({
            abi: EntryPointAbi,
            functionName: 'executeSafenetAction',
            args: [
              execSafenetActionArgs.safeTx,
              execSafenetActionArgs.spends,
              execSafenetActionArgs.debits,
              execSafenetActionArgs.records,
              this.processorSafes[request.chainId] // liquidity provider
            ]
          })
        }
      ],
      signerKey: this.processorPKey,
      nonceIncrement: options.nonceIncrement
    })

    // Log the safenet transaction in DB
    const tx = await this.transactionPersistence.store({
      ...execTransactionData,
      status: 'SUBMITTED',
      fulfillmentTxHash: hash
    })

    return tx
  }

  /**
   * Get a transaction by its safe-tx-hash
   * @param chainId The chain ID of the transaction
   * @param safeTxHash The safe-tx-hash of the transaction
   * @returns The transaction details
   */
  async getTransactionByHash(chainId: number, safeTxHash: Hash): Promise<TransactionDetailsDTO> {
    const transaction = await this.transactionPersistence.getBySafeTxHash(chainId, safeTxHash)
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
