import { Inject, Injectable, Logger } from '@nestjs/common'
import { ExecTransactionDTO } from './dto/exectransaction.dto'
import { ConfigService } from '@nestjs/config'
import { Address, Hex } from 'viem'
import { SUPPORTED_TOKENS } from '../../libs/config/config.static'
import { MetaTransactionData } from '@safe-global/safe-core-sdk-types'
import {
  InsufficientAllowanceError,
  NoGuardError,
  ProcessorInsufficientBalanceError,
  UserInsufficientBalanceError
} from './safenet.error'
import { TransactionService } from '../transaction/transaction.service'
import { SafenetTransactionEntity } from '../transaction/entity/safenet-transaction.entity'
import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { SafeService } from '../../libs/safe/safe.service'

@Injectable()
export class SafenetService {
  private readonly logger: Logger = new Logger(SafenetService.name)
  private readonly processorSafes: { [chainId: number]: Address }
  private readonly processorPKey: Hex
  private readonly relayerPKey: Hex
  private readonly guard: Address

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service,
    @Inject(SafeService)
    private readonly safeService: SafeService,
    @Inject(TransactionService)
    private readonly transactionService: TransactionService
  ) {
    this.processorPKey = configService.getOrThrow<Hex>('PROCESSOR_SIGNING_PRIVATE_KEY')
    this.relayerPKey = configService.getOrThrow<Hex>('RELAYER_PRIVATE_KEY')
    this.guard = configService.getOrThrow<Address>('GUARD_ADDRESS_SEPOLIA')
    this.processorSafes = {
      11155111: configService.getOrThrow<Address>('PROCESSOR_ADDRESS_SEPOLIA'),
      84532: configService.getOrThrow<Address>('PROCESSOR_ADDRESS_BASE_SEPOLIA')
    }
  }

  async execSafenetTransaction(request: ExecTransactionDTO): Promise<SafenetTransactionEntity> {
    this.logger.log('execSafenetTransaction', request)

    // Load token on source & destination chains
    const [tokenDest, tokenSrc] = await Promise.all([
      this.ethereumERC20Service.getToken({
        chainId: request.destChainId,
        token: SUPPORTED_TOKENS[request.fundsReqToken][request.destChainId]
      }),
      this.ethereumERC20Service.getToken({
        chainId: request.srcChainId,
        token: SUPPORTED_TOKENS[request.fundsReqToken][request.srcChainId]
      })
    ])

    // Load processor-safe (liquidity pool)
    const processorSafe = await this.safeService.loadSafe({
      chainId: request.destChainId,
      safeAddress: this.processorSafes[request.destChainId]
    })

    // Check balance of the processor-safe (liquidity pool)
    const processorTokenBalance = await this.ethereumERC20Service.getBalance({
      chainId: request.destChainId,
      token: tokenDest.address,
      account: processorSafe.address
    })
    if (processorTokenBalance < request.fundsReqAmount) {
      throw new ProcessorInsufficientBalanceError(tokenDest.address, request.destChainId)
    }

    // Load user-safe on source & destination chains
    const [userSafeDestChain, userSafeSrcChain] = await Promise.all([
      this.safeService.loadSafe({
        chainId: request.destChainId,
        safeAddress: request.safe
      }),
      this.safeService.loadSafe({
        chainId: request.srcChainId,
        safeAddress: request.safe
      })
    ])

    // Check user-safe setup (guard + allowance)
    const [userTokenBalance, allowance] = await Promise.all([
      this.ethereumERC20Service.getBalance({
        chainId: request.srcChainId,
        token: tokenSrc.address,
        account: request.safe
      }),
      this.ethereumERC20Service.getAllowance({
        chainId: request.srcChainId,
        token: tokenSrc.address,
        owner: request.safe,
        spender: this.processorSafes[request.srcChainId]
      })
    ])
    if (userTokenBalance < request.fundsReqAmount) {
      throw new UserInsufficientBalanceError(tokenSrc.address, request.srcChainId)
    }
    if (userSafeSrcChain.guard !== this.guard) {
      throw new NoGuardError(userSafeSrcChain.address, this.guard, request.srcChainId)
    }

    if (allowance < request.fundsReqAmount) {
      throw new InsufficientAllowanceError(
        request.safe,
        this.processorSafes[request.srcChainId],
        tokenSrc.address,
        request.srcChainId
      )
    }
    // TODO: Check there is no other allowance that could front-run the processor allowance
    // TODO: Check if there is no module that could front-run the processor allowance

    // Prepare provisioning transaction
    const provisioningTx: MetaTransactionData = {
      to: tokenDest.address,
      value: '0',
      data: EthereumERC20Service.encodeERC20Transfer({
        recipient: userSafeDestChain.address,
        amount: request.fundsReqAmount
      })
    }

    // Prepare user transaction
    const userTx: MetaTransactionData = {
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
        signatures: request.signatures
      })
    }

    // Bundle both txs into a multisend tx
    const safeTransaction = await this.safeService.createSafeTransaction({
      chainId: request.destChainId,
      safeAddress: processorSafe.address,
      transactions: [provisioningTx, userTx]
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
    const tx = await this.transactionService.add(request, processorSafe.address, hash)

    return tx
  }
}
