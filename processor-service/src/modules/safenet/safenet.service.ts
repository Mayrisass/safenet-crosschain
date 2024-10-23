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
   * Get Safenet balance for a given Safenet Safe
   * @param chainId Chain ID
   * @param safe Address of the Safe
   * @returns BalanceDTO
   * @throws NoGuardError
   */
  async getBalance(chainId: number, safe: Address): Promise<BalanceDTO> {
    // TODO: hardcoded source chain is fine in 1:many but not in many:many
    const sourceChainId = this.sourceChains[0]

    // Load user-safe on the source chain
    const userSafeSrcChain = await this.safeTransactionService.loadSafe({
      chainId: sourceChainId,
      safeAddress: safe
    })

    // TODO: this could be remove by safePersistence.getByChainIdAndSafeAddress()
    if (userSafeSrcChain.guard !== this.guards[sourceChainId]) {
      throw new NoGuardError(userSafeSrcChain.address, this.guards[sourceChainId], sourceChainId)
    }

    const response: BalanceDTO = {}
    for (const token of Object.keys(TOKENS)) {
      const { availableBalance } = await this.getTokenBalanceBreakdown(chainId, safe, token)
      response[token] = availableBalance
    }

    return response
  }

  async getTokenBalanceBreakdown(chainId: number, safe: Address, token: string): Promise<TokenBalanceBreakdownDTO> {
    // TODO: hardcoded source chain is fine in 1:many but not in many:many
    const sourceChainId = this.sourceChains[0]

    // Load user-safe on the source
    const userSafeSrcChain = await this.safeTransactionService.loadSafe({
      chainId: sourceChainId,
      safeAddress: safe
    })

    // TODO: this could be remove by safePersistence.getByChainIdAndSafeAddress()
    if (userSafeSrcChain.guard !== this.guards[sourceChainId]) {
      throw new NoGuardError(userSafeSrcChain.address, this.guards[sourceChainId], sourceChainId)
    }

    const balanceRequests = [
      // SOURCE CHAIN
      this.ethereumERC20Service.getBalance({
        chainId: sourceChainId,
        token: this.tokens[token][sourceChainId],
        account: safe
      }),
      // DESTINATION CHAIN
      sourceChainId !== chainId
        ? this.ethereumERC20Service.getBalance({
            chainId: chainId,
            token: this.tokens[token][chainId],
            account: safe
          })
        : Promise.resolve(0n),
      // PENDING PAYMENTS
      this.transactionPersistence
        .getProcessingBySafeAndToken(safe, token)
        .then((processingTxs) => processingTxs.reduce((prev, curr) => prev + curr.fundsReqAmount, 0n))
    ]

    const [balanceSrc, balanceDst, pendingPayment] = await Promise.all(balanceRequests)

    // Available Safenet balance corresponds to
    // + your balance on the source chain (amount that could be pre-fund by the processor)
    // + your balance on the destination chain (amount already available)
    // - the amount pre-funded by the processor and not settled yet
    const availableBalance = balanceSrc + balanceDst - pendingPayment

    return {
      availableBalance,
      balanceSrc,
      balanceDst,
      pendingPayment
    }
  }

  /**
   * Simulate a Safenet transaction against the guarantees
   * @param request ExecTransactionDTO
   * @returns SafenetTransactionEntity
   * @throws ProcessorInsufficientBalanceError
   * @throws UserInsufficientBalanceError
   * @throws NoGuardError
   * @throws InsufficientAllowanceError
   */
  async runGuaranteeChecks(request: ExecTransactionDTO): Promise<SimulationResultDTO> {
    const safenetAccount = await this.getSafe(request.srcChainId, request.safe)

    const response: SimulationResultDTO = {
      hasError: false,
      results: []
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

    // Run guarantee checks
    const result = await this.runGuaranteeChecks(request)
    if (result.hasError) {
      throw new Error(result.results.map(({ guarantee, message }) => `${guarantee}: ${message}`).join(' - '))
    }

    // Tokens on source and destination chains
    const tokenDestAddress = this.tokens[request.fundsReqToken][request.destChainId]
    const tokenSrcAddress = this.tokens[request.fundsReqToken][request.srcChainId]

    // Load processor-safe (liquidity pool)
    const processorSafe = await this.safeTransactionService.loadSafe({
      chainId: request.destChainId,
      safeAddress: this.processorSafes[request.destChainId]
    })

    // Check balance of the processor-safe (liquidity pool)
    const processorTokenBalance = await this.ethereumERC20Service.getBalance({
      chainId: request.destChainId,
      token: tokenDestAddress,
      account: processorSafe.address
    })
    if (processorTokenBalance < request.fundsReqAmount) {
      throw new ProcessorInsufficientBalanceError(tokenDestAddress, request.destChainId)
    }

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

    // Check user-safe setup (guard + allowance)
    const [{ availableBalance, balanceDst }, allowance] = await Promise.all([
      this.getTokenBalanceBreakdown(request.destChainId, request.safe, request.fundsReqToken),
      this.ethereumERC20Service.getAllowance({
        chainId: request.srcChainId,
        token: tokenSrcAddress,
        owner: request.safe,
        spender: this.processorSafes[request.srcChainId]
      })
    ])

    if (availableBalance < request.fundsReqAmount) {
      throw new UserInsufficientBalanceError(tokenSrcAddress, request.srcChainId)
    }

    if (balanceDst >= request.fundsReqAmount) {
      request.fundsReqAmount = 0n
    } else {
      // Correct the requested balance to account for funds that are already available on the destination chain
      request.fundsReqAmount -= balanceDst
    }

    // TODO: this could be remove by safePersistence.getByChainIdAndSafeAddress()
    if (userSafeSrcChain.guard !== this.guards[request.srcChainId]) {
      throw new NoGuardError(userSafeSrcChain.address, this.guards[request.srcChainId], request.srcChainId)
    }

    if (allowance < request.fundsReqAmount) {
      throw new InsufficientAllowanceError(
        request.safe,
        this.processorSafes[request.srcChainId],
        tokenSrcAddress,
        request.srcChainId
      )
    }
    // TODO: Check there is no other allowance that could front-run the processor allowance
    // TODO: Check if there is no module that could front-run the processor allowance

    // Processor signature to pass the guard
    // coSignerSignature = await signMessage({
    //   message: { raw: request.safeTxHash },
    //   privateKey: this.processorPKey
    // })
    // Non-EIP-191 signature required by Guard.sol:l113
    const signer = new ethers.utils.SigningKey(this.processorPKey)
    const processorSignature = ethers.utils.joinSignature(signer.signDigest(request.safeTxHash)) as Hex
    // Prepare user transaction
    const transactions: MetaTransactionData[] = [
      {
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
      }
    ]

    if (request.fundsReqAmount > 0n) {
      transactions.unshift({
        to: tokenDestAddress,
        value: '0',
        data: EthereumERC20Service.encodeERC20Transfer({
          recipient: userSafeDestChain.address,
          amount: request.fundsReqAmount
        })
      })
    }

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
  async settleSafenetTransactions(safenetTransactions: SafenetTransactionEntity[]): Promise<void> {
    const settlementChainId = this.sourceChains[0]
    const processor = this.processorSafes[settlementChainId]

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
        to: this.tokens[safenetTx.fundsReqToken][safenetTx.srcChainId],
        value: '0',
        data: EthereumERC20Service.encodeERC20TransferFrom({
          sender: safenetTx.safe,
          recipient: processor,
          amount: safenetTx.fundsReqAmount
        })
      })
    }

    const safeTransaction = await this.safeService.createSafeTransaction({
      chainId: settlementChainId,
      safeAddress: processor,
      transactions: txs
    })

    // Sign the transaction
    const signedSafeTransaction = await this.safeService.signSafeTransaction({
      chainId: settlementChainId,
      safeAddress: processor,
      signerKey: this.processorPKey,
      safeTransaction
    })

    // Relay the transaction
    const hash = await this.safeService.executeSafeTransaction({
      chainId: settlementChainId,
      safeAddress: processor,
      relayerKey: this.relayerPKey,
      safeTransaction: signedSafeTransaction
    })
    this.logger.debug(`settleSafenetTransaction: Transaction submitted - hash: ${hash}`)

    // Mark all the txs as SETTLED
    // TODO: Optimization - Transactionnal Batch update
    await Promise.all(safenetTransactions.map(({ id }) => this.transactionPersistence.markAsSettled(id, hash)))
  }
}
