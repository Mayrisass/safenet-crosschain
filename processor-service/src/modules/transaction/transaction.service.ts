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
  SkipExecutionError
} from './transaction.error'
import { TransactionPersistence } from '../persistence/transaction.persistence'
import { SafenetTransactionEntity } from '../persistence/entity/safenet-transaction.entity'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'
import { SafeTransactionService } from '../../libs/safe/safe.transaction.service'
import * as ethers from 'ethers'
import { GuaranteeCheck } from './guarantee/guarantee.check'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { SimulationResultDTO, SimulationResultStatus } from './dto/simulation.dto'
import { AccountService } from '../account/account.service'
import { RelayerService } from '../relayer/relayer.service'

@Injectable()
export class TransactionService {
  private readonly logger: Logger = new Logger(TransactionService.name)

  private readonly processorSafes: Record<number, Address>
  private readonly guards: Record<number, Address>
  private readonly tokens: Record<string, Record<number, Address>>
  private readonly processorPKey: Hex
  private readonly guaranteesCheckServices = new Map<string, GuaranteeCheck>()

  constructor(
    @Inject(ConfigService)
    configService: ConfigService,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(TransactionPersistence)
    private readonly transactionPersistence: TransactionPersistence,
    @Inject(AccountService)
    private readonly accountService: AccountService,
    @Inject(RelayerService)
    private readonly relayerService: RelayerService,
    @Inject(NoContractRecipientGuaranteeCheck)
    noContractRecipientGuaranteeCheck: NoContractRecipientGuaranteeCheck,
    @Inject(NoDelegateCallGuaranteeCheck)
    noDelegateCallGuaranteeCheck: NoDelegateCallGuaranteeCheck,
    @Inject(RecipientSignatureGuaranteeCheck)
    recipientSignatureGuaranteeCheck: RecipientSignatureGuaranteeCheck
  ) {
    this.processorPKey = configService.getOrThrow<Hex>('processors.signing_key')
    this.guards = configService.getOrThrow<Address>('guards')
    this.processorSafes = configService.getOrThrow<Address>('processors.safes')
    this.tokens = configService.getOrThrow<Record<string, Record<number, Address>>>('tokens')

    // Configure Guarantees Check Services
    this.guaranteesCheckServices.set(noContractRecipientGuaranteeCheck.id, noContractRecipientGuaranteeCheck)
    this.guaranteesCheckServices.set(noDelegateCallGuaranteeCheck.id, noDelegateCallGuaranteeCheck)
    this.guaranteesCheckServices.set(recipientSignatureGuaranteeCheck.id, recipientSignatureGuaranteeCheck)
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

    const safenetAccount = await this.accountService.getSafe(request.chainId, request.safe)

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
        account: this.processorSafes[request.chainId]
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

    // Relay the transaction
    const hash = await this.relayerService.relay({
      chainId: request.chainId,
      safeAddress: this.processorSafes[request.chainId],
      transactions,
      signerKey: this.processorPKey,
      nonceIncrement: options.nonceIncrement
    })

    // Log the safenet transaction in DB
    const tx = await this.transactionPersistence.store(request, this.processorSafes[request.chainId], hash)

    return tx
  }
}
