import { Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ExecTransactionDTO } from './dto/exectransaction.dto'
import { ConfigService } from '@nestjs/config'
import { Address, concat, getAddress, Hex, Log, parseAbiItem, slice } from 'viem'
import { MetaTransactionData } from '@safe-global/safe-core-sdk-types'
import {
  InsufficientAllowanceError,
  InvalidGuaranteeIdError,
  NoGuardError,
  ProcessorInsufficientBalanceError,
  SkipExecutionError
} from './safenet.error'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import {
  SafenetTransactionEntity,
  SafenetTransactionFundsSettlementEntity
} from '../persistence/entity/safenet-transaction.entity'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafePersistence } from '../persistence/safe.persistence'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { BalanceDTO, TokenBalanceBreakdownDTO } from './dto/balance.dto'
import * as ethers from 'ethers'
import { SafenetSafeDTO } from './dto/safenet-safe.dto'
import { GuaranteeCheck } from './guarantee/guarantee.check'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { SimulationResultDTO, SimulationResultStatus } from './dto/simulation.dto'
import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { SafeNotFoundException } from '../persistence/persistence.error'

@Injectable()
export class SafenetService implements OnModuleInit {
  private readonly logger: Logger = new Logger(SafenetService.name)
  private readonly processorSafes: Record<number, Address>
  private readonly guards: Record<number, Address>
  private readonly chainIds: Array<number>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly guarantees: Array<string>
  private readonly processorPKey: Hex
  private readonly relayerPKey: Hex
  private readonly guaranteesCheckServices = new Map<string, GuaranteeCheck>()

  constructor(
    @Inject(ConfigService)
    configService: ConfigService,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(SafeService)
    private readonly safeService: SafeService,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(TransactionPersistence)
    private readonly transactionPersistence: TransactionPersistence,
    @Inject(SettlementPersistence)
    private readonly settlementPersistence: SettlementPersistence,
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
    @Inject(EthereumEventListenerService)
    private readonly ethereumEventListenerService: EthereumEventListenerService,
    @Inject(NoContractRecipientGuaranteeCheck)
    noContractRecipientGuaranteeCheck: NoContractRecipientGuaranteeCheck,
    @Inject(NoDelegateCallGuaranteeCheck)
    noDelegateCallGuaranteeCheck: NoDelegateCallGuaranteeCheck,
    @Inject(RecipientSignatureGuaranteeCheck)
    recipientSignatureGuaranteeCheck: RecipientSignatureGuaranteeCheck
  ) {
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.relayerPKey = configService.getOrThrow<Hex>('relayer.signing_key')
    this.guards = configService.getOrThrow<Address>('guards')
    this.processorSafes = configService.getOrThrow<Address>('processors.safes')
    this.chainIds = configService.getOrThrow<number[]>('chains')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    this.guarantees = configService.getOrThrow<Array<string>>('guarantees')

    // Configure Guarantees Check Services
    this.guaranteesCheckServices.set(noContractRecipientGuaranteeCheck.id, noContractRecipientGuaranteeCheck)
    this.guaranteesCheckServices.set(noDelegateCallGuaranteeCheck.id, noDelegateCallGuaranteeCheck)
    this.guaranteesCheckServices.set(recipientSignatureGuaranteeCheck.id, recipientSignatureGuaranteeCheck)
  }

  async onModuleInit() {
    // Start listening to events
    for (const chainId of this.chainIds) {
      await this.ethereumEventListenerService.registerEventListener({
        jobName: 'changed-guard',
        chainId,
        onEventCallback: this.onChangedGuard.bind(this),
        eventDefinition: {
          events: [
            parseAbiItem('event ChangedGuard(address indexed guard)'), // v1.4.1+
            parseAbiItem('event ChangedGuard(address guard)') // before v1.4.1
          ]
        }
      })
    }
  }

  /**
   * Handle the ChangedGuard event
   * Triggered by Ethereum EventsListener
   * @param chainId Chain ID
   * @param event Log Event
   */
  async onChangedGuard(chainId: number, event: Log): Promise<void> {
    const safe = getAddress(event.address)

    // Extract the address of the guard
    let guard: Address
    if (event.data === '0x') {
      // v1.4.1+ - field `guard` indexed
      guard = getAddress(slice(event.topics[1] as Hex, 12)) // bytes32 to Address (20 bytes)
    } else {
      // before v1.4.1 - field `guard` non indexed
      guard = getAddress(slice(event.data, 12)) // bytes32 to Address (20 bytes)
    }

    if (guard === this.guards[chainId]) {
      // Note: default to all available guarantees
      await this.registerSafe({ safe, chainId, guarantees: this.guarantees })
    } else {
      await this.unregisterSafe({ safe, chainId })
    }
  }

  /**
   * Register a Safenet-enabled Safe in the processor DB.
   * @param request {safe: Address, chainId: number, guarantees: string[]}
   */
  async registerSafe({
    safe,
    chainId,
    guarantees
  }: {
    safe: Address
    chainId: number
    guarantees: string[]
  }): Promise<void> {
    this.logger.log({ msg: 'Register Safenet account', safe, chainId })

    // Check if the safe is already registered and active
    const account = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe)
    if (account && account.active) {
      this.logger.warn({ msg: 'Safe already registered and active', safe, chainId })
      return
    }

    // Activate the account if it exists and was unregistered previously
    if (account && !account.active) {
      await this.safePersistence.activate(chainId, safe)
    }

    // Register the account if brand new
    const guard = this.guards[chainId]
    await this.safePersistence.store(chainId, safe, guard, guarantees)
  }

  /**
   * Unregister a Safenet-enabled Safe from the processor DB.
   * @param request {safe: Address, chainId: number}
   */
  async unregisterSafe({ safe, chainId }: { safe: Address; chainId: number }): Promise<void> {
    this.logger.log({ msg: 'Unregister Safenet account', safe, chainId })
    // Check if the safe is registered and active
    const account = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe)
    if (!account || !account.active) {
      // skip if the safe was not registered before
      return
    }

    if (account.active) {
      await this.safePersistence.deactivate(chainId, safe)
    }
  }

  /**
   * Find a Safenet-enabled Safe from the processor DB.
   * @param chainId Chain ID
   * @param safe Address of the Safe
   * @returns SafenetSafeDTO
   * @throws SafeNotFoundException
   */
  async getSafe(chainId: number, safe: Address): Promise<SafenetSafeDTO> {
    const account = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe, { active: true })
    if (!account) {
      throw new SafeNotFoundException(safe)
    }

    return {
      safe,
      chainId,
      guard: account.guard,
      guarantees: account.guarantees.map(({ guarantee }) => guarantee)
    }
  }

  /**
   * Get Safenet balance for a given Safenet Safe
   * @param safe Address of the Safe
   * @returns BalanceDTO
   */
  async getBalance(safe: Address): Promise<BalanceDTO> {
    const response: BalanceDTO = {}
    for (const token of Object.keys(this.tokens)) {
      const { availableBalance } = await this.getTokenBalanceBreakdown(safe, token)
      response[token] = availableBalance
    }

    return response
  }

  async getTokenBalanceBreakdown(safe: Address, token: string): Promise<TokenBalanceBreakdownDTO> {
    // Retrieve all safenet-enabled safes registered for the given address
    const safes = await this.safePersistence.getByAddress(safe)

    // Fetch balances on all chains
    const balanceRequests = safes.map(async ({ chainId }) => {
      const balance = await this.ethereumERC20Service.getBalance({
        chainId,
        token: this.tokens[token][chainId],
        account: safe
      })
      return { balance, chainId }
    })

    const balances = await Promise.all(balanceRequests)

    // Fetch processing payment/settlement
    const pendingPayment = await this.settlementPersistence
      .getProcessingBySafeAndToken(safe, token)
      .then((processingSettlements) => processingSettlements.reduce((prev, curr) => prev + curr.amount, 0n))

    // Available Safenet balance corresponds to
    // + your balance on all chains (amount that could be pre-fund by the processor)
    // - the amount pre-funded by the processor and not settled yet
    const availableBalance =
      // Balance on all chains
      balances.reduce((acc, { balance }) => acc + balance, 0n) -
      // minus pending payment
      pendingPayment

    return {
      availableBalance,
      pendingPayment,
      breakdown: balances.reduce((prev, { balance, chainId }) => ({ ...prev, [chainId]: balance }), {})
    }
  }

  /**
   * Simulate a Safenet transaction against the guarantees
   * @param request ExecTransactionDTO
   * @returns SafenetTransactionEntity
   * @throws InvalidGuaranteeIdError
   */
  async runGuaranteeChecks(request: ExecTransactionDTO): Promise<SimulationResultDTO> {
    const response: SimulationResultDTO = {
      hasError: false,
      hasPending: false,
      results: []
    }

    const safenetAccount = await this.getSafe(request.chainId, request.safe)

    for (const guarantee of safenetAccount.guarantees) {
      const guaranteeCheckService = this.guaranteesCheckServices.get(guarantee)
      if (!guaranteeCheckService) {
        throw new InvalidGuaranteeIdError(guarantee)
      }
      const result = await guaranteeCheckService.check(request)
      response.results.push(result)

      if (result.status === SimulationResultStatus.failure) {
        response.hasError = true
      }
      if (result.status === SimulationResultStatus.pending) {
        response.hasPending = true
      }
    }
    return response
  }

  /**
   * Execute a Safenet transaction.
   * @param request ExecTransactionDTO
   * @param options {nonceIncrement: number} Increment to apply to the processor-safe nonce
   * @returns SafenetTransactionEntity
   * @throws ProcessorInsufficientBalanceError
   * @throws NoGuardError
   * @throws InsufficientAllowanceError
   * @throws InvalidGuaranteeIdError
   */
  async execSafenetTransaction(
    request: ExecTransactionDTO,
    options: { nonceIncrement?: number } = { nonceIncrement: 0 }
  ): Promise<SafenetTransactionEntity> {
    this.logger.log({ msg: 'execSafenetTransaction', request })

    const transactions: MetaTransactionData[] = []

    // Run guarantee checks
    const result = await this.runGuaranteeChecks(request)
    if (result.hasError || result.hasPending) {
      throw new SkipExecutionError(result)
    }

    // Load processor-safe (liquidity pool)
    const processorSafe = await this.safeTransactionService.loadSafe({
      chainId: request.chainId,
      safeAddress: this.processorSafes[request.chainId]
    })

    // Perform extra verification if the transaction requires prefunding from the processor
    if (request.fundsRequested && request.fundsSources.length > 0) {
      // Load user-safe on source chains
      const sourceGuardChecks = request.fundsSources.map(({ chainId }) =>
        this.safeTransactionService
          .loadSafe({
            chainId,
            safeAddress: request.safe
          })
          .then((safe) => {
            if (safe.guard !== this.guards[chainId]) {
              throw new NoGuardError(safe.address, this.guards[chainId], chainId)
            }
            return safe
          })
      )
      await Promise.all(sourceGuardChecks)

      // Tokens on source and destination chains
      const tokenDestAddress = this.tokens[request.fundsRequested.token][request.chainId]

      // Check balance of the processor-safe (liquidity pool)
      const processorTokenBalance = await this.ethereumERC20Service.getBalance({
        chainId: request.chainId,
        token: tokenDestAddress,
        account: processorSafe.address
      })
      if (processorTokenBalance < request.fundsRequested.amount) {
        throw new ProcessorInsufficientBalanceError(tokenDestAddress, request.chainId)
      }

      // Verify the allowances on all source chains
      const allowanceChecks: Promise<void>[] = []
      request.fundsSources.forEach(({ chainId, amount }) => {
        const tokenSrcAddress = this.tokens[request.fundsRequested!.token][chainId]

        allowanceChecks.push(
          this.ethereumERC20Service
            .getAllowance({
              chainId,
              token: tokenSrcAddress,
              owner: request.safe,
              spender: this.processorSafes[chainId]
            })
            .then((allowance) => {
              if (allowance < amount) {
                throw new InsufficientAllowanceError(
                  request.safe,
                  this.processorSafes[chainId],
                  tokenSrcAddress,
                  chainId
                )
              }
            })
        )
      })

      await Promise.all(allowanceChecks)

      // TODO: Check there is no other allowance that could front-run the processor allowance
      // TODO: Check if there is no module that could front-run the processor allowance

      // Add pre-funding transaction
      transactions.push({
        to: tokenDestAddress,
        value: '0',
        data: EthereumERC20Service.encodeERC20Transfer({
          recipient: request.safe,
          amount: request.fundsRequested.amount
        })
      })
    }

    // Processor signature to pass the guard
    // coSignerSignature = await signMessage({
    //   message: { raw: request.safeTxHash },
    //   privateKey: this.processorPKey
    // })
    // Non-EIP-191 signature required by Guard.sol:l113
    const signer = new ethers.utils.SigningKey(this.processorPKey)
    const processorSignature = ethers.utils.joinSignature(signer.signDigest(request.safeTxHash)) as Hex

    // Add user transaction
    transactions.push({
      to: request.safe,
      value: '0',
      data: SafeService.encodeSafeExecTransaction({
        to: request.to,
        value: request.value,
        data: request.data,
        operation: parseInt(request.operation),
        safeTxGas: request.safeTxGas,
        baseGas: request.baseGas,
        gasPrice: request.gasPrice,
        gasToken: request.gasToken,
        refundReceiver: request.refundReceiver,
        signatures: concat([request.signatures, processorSignature]) // Inject the processor signature at the end
      })
    })

    // Bundle both txs into a multisend tx
    const safeTransaction = await this.safeService.createSafeTransaction({
      chainId: request.chainId,
      safeAddress: processorSafe.address,
      transactions,
      nonce: processorSafe.nonce + (options.nonceIncrement ?? 0)
    })

    // Sign the transaction
    const signedSafeTransaction = await this.safeService.signSafeTransaction({
      chainId: request.chainId,
      safeAddress: processorSafe.address,
      signerKey: this.processorPKey,
      safeTransaction
    })

    // Relay the transaction
    const hash = await this.safeService.executeSafeTransaction({
      chainId: request.chainId,
      safeAddress: processorSafe.address,
      relayerKey: this.relayerPKey,
      safeTransaction: signedSafeTransaction
    })

    // Log the safenet transaction in DB
    const tx = await this.transactionPersistence.store(request, processorSafe.address, hash)

    return tx
  }

  /**
   * Execute a batch of Safenet settlements.
   * @param chainId
   * @param settlements
   */
  async executeSettlements(chainId: number, settlements: SafenetTransactionFundsSettlementEntity[]): Promise<void> {
    if (settlements.length === 0) {
      return
    }

    const processor = this.processorSafes[chainId]

    // Bundle all settlement txs into a large MultiSend transaction
    //TODO: Optimization - accumulate same-safe/same-token safenet-txs into one single tx
    // TODO: This will fail with out of gas if we have too many txs to settle
    const txs: MetaTransactionData[] = []
    for (const s of settlements) {
      // We do not want to create a 0 value transfer for the 0 funds request,
      // We skip it to avoid unnecessary gas cost and later mark the tx as settled
      // NOTE: This is not the same array which will be used to mark transactions as settled
      // in the database. For that, the one passed as argument to this function will be used.
      if (s.amount === 0n) {
        continue
      }

      txs.push({
        to: this.tokens[s.token][chainId],
        value: '0',
        data: EthereumERC20Service.encodeERC20TransferFrom({
          sender: s.transaction.safe,
          recipient: processor,
          amount: s.amount
        })
      })
    }

    // only create the transaction if there are any txs to settle
    let hash
    if (txs.length > 0) {
      const safeTransaction = await this.safeService.createSafeTransaction({
        chainId,
        safeAddress: processor,
        transactions: txs
      })

      // Sign the transaction
      const signedSafeTransaction = await this.safeService.signSafeTransaction({
        chainId,
        safeAddress: processor,
        signerKey: this.processorPKey,
        safeTransaction
      })

      // Relay the transaction
      hash = await this.safeService.executeSafeTransaction({
        chainId,
        safeAddress: processor,
        relayerKey: this.relayerPKey,
        safeTransaction: signedSafeTransaction
      })
      this.logger.debug(`settleSafenetTransaction: Transaction submitted - hash: ${hash}`)
    }

    // Mark all the txs as SETTLED
    // TODO: Optimization - Transactionnal Batch update
    await Promise.all(settlements.map(({ id }) => this.settlementPersistence.markAsSettled(id, hash)))
  }
}
