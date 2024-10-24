import { Inject, Injectable, Logger } from '@nestjs/common'
import { ExecTransactionDTO } from './dto/exectransaction.dto'
import { ConfigService } from '@nestjs/config'
import { Address, concat, Hex } from 'viem'
import { MetaTransactionData } from '@safe-global/safe-core-sdk-types'
import {
  InsufficientAllowanceError,
  InvalidGuaranteeIdError,
  NoGuardError,
  ProcessorInsufficientBalanceError,
  UserInsufficientBalanceError
} from './safenet.error'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafePersistence } from '../persistence/safe.persistence'
import { RegisterSafeDTO } from './dto/registersafe.dto'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import { BalanceDTO, TokenBalanceBreakdownDTO } from './dto/balance.dto'
import { TOKENS } from '../../libs/config/config.static'
import { ConfigDTO } from './dto/config.dto'
import * as ethers from 'ethers'
import { SafenetSafeDTO } from './dto/safenet-safe.dto'
import { GuaranteeCheck } from './guarantee/guarantee.check'
import { NoDelegateCallGuaranteeCheck } from './guarantee/guarantee.check.nodelegatecall'
import { NoContractRecipientGuaranteeCheck } from './guarantee/guarantee.check.nocontractrecipient'
import { RecipientSignatureGuaranteeCheck } from './guarantee/guarantee.check.recipientsignature'
import { SimulationResultDTO } from './dto/simulation.dto'
import { SafeNotFoundException } from '../persistence/persistence.error'

@Injectable()
export class SafenetService {
  private readonly logger: Logger = new Logger(SafenetService.name)
  private readonly processorSafes: Record<number, Address>
  private readonly guards: Record<number, Address>
  private readonly sourceChains: Array<number>
  private readonly destinationChains: Array<number>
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
    @Inject(SafePersistence)
    private readonly safePersistence: SafePersistence,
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
    this.sourceChains = configService.getOrThrow<number[]>('chains.sources')
    this.destinationChains = configService.getOrThrow<number[]>('chains.destinations')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')
    this.guarantees = configService.getOrThrow<Array<string>>('guarantees')

    // Configure Guarantees Check Services
    this.guaranteesCheckServices.set(noContractRecipientGuaranteeCheck.id, noContractRecipientGuaranteeCheck)
    this.guaranteesCheckServices.set(noDelegateCallGuaranteeCheck.id, noDelegateCallGuaranteeCheck)
    this.guaranteesCheckServices.set(recipientSignatureGuaranteeCheck.id, recipientSignatureGuaranteeCheck)
  }

  /**
   * Return the Safenet Config including chains, guards and tokens supported
   * @returns ConfigDTO
   */
  async getConfig(): Promise<ConfigDTO> {
    return {
      chains: {
        sources: this.sourceChains,
        destinations: this.destinationChains
      },
      guards: this.guards,
      tokens: this.tokens,
      processors: this.processorSafes,
      guarantees: this.guarantees
    }
  }

  /**
   * Register a Safenet-enabled Safe in the processor DB.
   * Verify the Safe is deployed on the source chain and has the guard enabled
   * Note: We should register directly from on-chain events in the future
   * @param request RegisterSafeDTO
   * @returns SafenetSafeDTO
   * @throws NoGuardError
   */
  async registerSafe(request: RegisterSafeDTO): Promise<SafenetSafeDTO> {
    this.logger.log('registerSafe', request)

    // TODO: Check is the chainId is supported (chains.sources)

    const chainId = request.chainId
    const { guard } = await this.safeTransactionService.loadSafe({ chainId, safeAddress: request.safe })

    if (guard !== this.guards[chainId]) {
      throw new NoGuardError(request.safe, this.guards[chainId], chainId)
    }

    // Enable all guarantees by default
    // TODO: Should fail if an unknown guarantee is provided (use ZodPipes to validate the input)
    const guarantees = (request.guarantees || []).filter((guarantee) => this.guarantees.includes(guarantee))

    await this.safePersistence.store(chainId, request.safe, guard, guarantees)

    return {
      safe: request.safe,
      chainId,
      guard,
      guarantees
    }
  }

  /**
   * Find a Safenet-enabled Safe from the processor DB.
   * @param chainId Chain ID
   * @param safe Address of the Safe
   * @returns SafenetSafeDTO
   */
  async getSafe(chainId: number, safe: Address): Promise<SafenetSafeDTO> {
    const { guard, guarantees } = await this.safePersistence.getByChainIdAndSafeAddress(chainId, safe)
    return {
      safe,
      chainId,
      guard,
      guarantees: guarantees.map(({ guarantee }) => guarantee)
    }
  }

  /**
   * Get Safenet balance for a given Safenet Safe on a destination chain
   * @param destChainId Destination Chain ID
   * @param safe Address of the Safe
   * @returns BalanceDTO
   * @throws NoGuardError
   */
  async getBalance(destChainId: number, safe: Address): Promise<BalanceDTO> {
    const response: BalanceDTO = {}
    for (const token of Object.keys(TOKENS)) {
      const { availableBalance } = await this.getTokenBalanceBreakdown(destChainId, safe, token)
      response[token] = availableBalance
    }

    return response
  }

  async getTokenBalanceBreakdown(destChainId: number, safe: Address, token: string): Promise<TokenBalanceBreakdownDTO> {
    // Retrieve all safenet-enabled safes registered for the given address
    const safes = await this.safePersistence.getByAddress(safe)

    const chainIds = [...new Set([...safes.map(({ chainId }) => chainId), destChainId])]

    // Fetch balances on all chains
    const balanceRequests = chainIds.map(async (chainId) => {
      const balance = await this.ethereumERC20Service.getBalance({
        chainId,
        token: this.tokens[token][chainId],
        account: safe
      })
      return { balance, chainId }
    })

    const balances = await Promise.all(balanceRequests)

    // Fetch processing payment/settlement
    const pendingPayment = await this.transactionPersistence
      .getProcessingBySafeAndToken(safe, token)
      .then((processingTxs) => processingTxs.reduce((prev, curr) => prev + curr.fundsReqAmount, 0n))

    // Available Safenet balance corresponds to
    // + your balance on the source chains (amount that could be pre-fund by the processor)
    // + your balance on the destination chain (amount already available)
    // - the amount pre-funded by the processor and not settled yet
    const availableBalance =
      // Balance on the destination chain
      balances.find(({ chainId }) => chainId === destChainId)!.balance +
      // Plus max balance on the other chains
      balances
        .filter(({ chainId }) => chainId !== destChainId)
        .reduce((prev, { balance }) => (balance > prev ? balance : prev), 0n) -
      // minus pending payment
      pendingPayment

    // TODO:switch back to line below once issue #73 is solved
    //const availableBalance = balances.reduce((prev, { balance }) => prev + balance, 0n) - pendingPayment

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
   * @throws InsufficientAllowanceError
   */
  async runGuaranteeChecks(request: ExecTransactionDTO): Promise<SimulationResultDTO> {
    const response: SimulationResultDTO = {
      hasError: false,
      results: []
    }

    let safenetAccount: SafenetSafeDTO
    try {
      safenetAccount = await this.getSafe(request.srcChainId, request.safe)
    } catch (error) {
      // Skip if the safe is not registered in the processor DB (no guard == no guarantees)
      // This happens when we use funds available on the destination chain
      if (error instanceof SafeNotFoundException) {
        return response
      }
      throw error
    }

    for (const guarantee of safenetAccount.guarantees) {
      let success = false
      let message = ''
      try {
        const guaranteeCheckService = this.guaranteesCheckServices.get(guarantee)
        if (!guaranteeCheckService) {
          throw new InvalidGuaranteeIdError(guarantee)
        }
        success = await guaranteeCheckService.check(request)
      } catch (error: any) {
        success = false
        message = error.message || String(error)
        response.hasError = true
      }
      response.results.push({ guarantee, success, message })
    }
    return response
  }

  /**
   * Execute a Safenet transaction.
   * @param request ExecTransactionDTO
   * @param options {nonceIncrement: number} Increment to apply to the processor-safe nonce
   * @returns SafenetTransactionEntity
   * @throws ProcessorInsufficientBalanceError
   * @throws UserInsufficientBalanceError
   * @throws NoGuardError
   * @throws InsufficientAllowanceError
   * @throws InvalidGuaranteeIdError
   */
  async execSafenetTransaction(
    request: ExecTransactionDTO,
    options: { nonceIncrement?: number } = { nonceIncrement: 0 }
  ): Promise<SafenetTransactionEntity> {
    this.logger.log('execSafenetTransaction', request)

    const transactions: MetaTransactionData[] = []

    // Run guarantee checks
    const result = await this.runGuaranteeChecks(request)
    if (result.hasError) {
      throw new Error(result.results.map(({ guarantee, message }) => `${guarantee}: ${message}`).join(' - '))
    }

    // Load processor-safe (liquidity pool)
    const processorSafe = await this.safeTransactionService.loadSafe({
      chainId: request.destChainId,
      safeAddress: this.processorSafes[request.destChainId]
    })

    // Load user-safe on source & destination chains
    const [userSafeDestChain, userSafeSrcChain] = await Promise.all([
      this.safeTransactionService.loadSafe({
        chainId: request.destChainId,
        safeAddress: request.safe
      }),
      this.safeTransactionService.loadSafe({
        chainId: request.srcChainId,
        safeAddress: request.safe
      })
    ])

    // Perform extra verification if the transaction requires prefunding from the processor
    if (request.fundsRequested) {
      // the guard is only required when fronting funds from a source chain
      // NOTE: move it outside of this block when we will merge source & destination chains
      if (userSafeSrcChain.guard !== this.guards[request.srcChainId]) {
        throw new NoGuardError(userSafeSrcChain.address, this.guards[request.srcChainId], request.srcChainId)
      }

      // Tokens on source and destination chains
      const tokenDestAddress = this.tokens[request.fundsRequested.token][request.destChainId]
      const tokenSrcAddress = this.tokens[request.fundsRequested.token][request.srcChainId]

      // Check balance of the processor-safe (liquidity pool)
      const processorTokenBalance = await this.ethereumERC20Service.getBalance({
        chainId: request.destChainId,
        token: tokenDestAddress,
        account: processorSafe.address
      })
      if (processorTokenBalance < request.fundsRequested.amount) {
        throw new ProcessorInsufficientBalanceError(tokenDestAddress, request.destChainId)
      }

      // Check user-safe balance and allowance
      const [{ availableBalance }, allowance] = await Promise.all([
        this.getTokenBalanceBreakdown(request.destChainId, request.safe, request.fundsRequested.token),
        this.ethereumERC20Service.getAllowance({
          chainId: request.srcChainId,
          token: tokenSrcAddress,
          owner: request.safe,
          spender: this.processorSafes[request.srcChainId]
        })
      ])

      if (availableBalance < request.fundsRequested.amount) {
        throw new UserInsufficientBalanceError(tokenSrcAddress, request.srcChainId)
      }

      if (allowance < request.fundsRequested.amount) {
        throw new InsufficientAllowanceError(
          request.safe,
          this.processorSafes[request.srcChainId],
          tokenSrcAddress,
          request.srcChainId
        )
      }
      // TODO: Check there is no other allowance that could front-run the processor allowance
      // TODO: Check if there is no module that could front-run the processor allowance

      // Add pre-funding transaction
      transactions.push({
        to: tokenDestAddress,
        value: '0',
        data: EthereumERC20Service.encodeERC20Transfer({
          recipient: userSafeDestChain.address,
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
      to: userSafeDestChain.address,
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
      chainId: request.destChainId,
      safeAddress: processorSafe.address,
      transactions,
      nonce: processorSafe.nonce + (options.nonceIncrement ?? 0)
    })

    // Sign the transaction
    const signedSafeTransaction = await this.safeService.signSafeTransaction({
      chainId: request.destChainId,
      safeAddress: processorSafe.address,
      signerKey: this.processorPKey,
      safeTransaction
    })

    // Relay the transaction
    const hash = await this.safeService.executeSafeTransaction({
      chainId: request.destChainId,
      safeAddress: processorSafe.address,
      relayerKey: this.relayerPKey,
      safeTransaction: signedSafeTransaction
    })

    // Log the safenet transaction in DB
    const tx = await this.transactionPersistence.store(request, processorSafe.address, hash)

    return tx
  }

  /**
   * Settle a batch of Safenet transactions.
   * @param safenetTransactions
   */
  async settleSafenetTransactions(
    sourceChainId: number,
    safenetTransactions: SafenetTransactionEntity[]
  ): Promise<void> {
    if (safenetTransactions.length === 0) {
      return
    }

    const processor = this.processorSafes[sourceChainId]

    // Bundle all settlement txs into a large MultiSend transaction
    //TODO: Optimization - accumulate same-safe/same-token safenet-txs into one single tx
    // TODO: This will fail with out of gas if we have too many txs to settle
    const txs: MetaTransactionData[] = []
    for (const safenetTx of safenetTransactions) {
      // We do not want to create a 0 value transfer for the 0 funds request,
      // We skip it to avoid unnecessary gas cost and later mark the tx as settled
      // NOTE: This is not the same array which will be used to mark transactions as settled
      // in the database. For that, the one passed as argument to this function will be used.
      if (safenetTx.fundsReqAmount === 0n) {
        continue
      }

      txs.push({
        to: this.tokens[safenetTx.fundsReqToken][sourceChainId],
        value: '0',
        data: EthereumERC20Service.encodeERC20TransferFrom({
          sender: safenetTx.safe,
          recipient: processor,
          amount: safenetTx.fundsReqAmount
        })
      })
    }

    // only create the transaction if there are any txs to settle
    let hash
    if (txs.length > 0) {
      const safeTransaction = await this.safeService.createSafeTransaction({
        chainId: sourceChainId,
        safeAddress: processor,
        transactions: txs
      })

      // Sign the transaction
      const signedSafeTransaction = await this.safeService.signSafeTransaction({
        chainId: sourceChainId,
        safeAddress: processor,
        signerKey: this.processorPKey,
        safeTransaction
      })

      // Relay the transaction
      hash = await this.safeService.executeSafeTransaction({
        chainId: sourceChainId,
        safeAddress: processor,
        relayerKey: this.relayerPKey,
        safeTransaction: signedSafeTransaction
      })
      this.logger.debug(`settleSafenetTransaction: Transaction submitted - hash: ${hash}`)
    }

    // Mark all the txs as SETTLED
    // TODO: Optimization - Transactionnal Batch update
    await Promise.all(safenetTransactions.map(({ id }) => this.transactionPersistence.markAsSettled(id, hash)))
  }
}
