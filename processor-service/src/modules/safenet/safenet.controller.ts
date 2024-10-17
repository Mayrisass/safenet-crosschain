import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, UsePipes } from '@nestjs/common'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import { SafenetService } from './safenet.service'
import { RegisterSafeDTO, registerSafeDTOSchema } from './dto/registersafe.dto'
import { Address } from 'viem'
import { SafenetScheduler } from './safenet.scheduler'
import { zc } from '../../libs/validation/zod.custom'
import { BalanceDTO } from './dto/balance.dto'
import { ConfigDTO } from './dto/config.dto'
import { SafenetSafeDTO } from './dto/safenet-safe.dto'
import { ConfigService } from '@nestjs/config'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { SimulationResultDTO } from './dto/simulation.dto'

@Controller('/safenet')
export class SafenetController {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @Inject(SafenetService)
    private readonly safenetService: SafenetService,
    @Inject(SafenetScheduler)
    private readonly safenetScheduler: SafenetScheduler,
    @Inject(SafenetMultisigTxParser)
    private readonly safenetMultisigTxParser: SafenetMultisigTxParser
  ) {}

  @Get('/config')
  async getConfig(): Promise<ConfigDTO> {
    return this.safenetService.getConfig()
  }

  @Post('/register')
  @UsePipes(new ZodValidationPipe(registerSafeDTOSchema))
  async register(@Body() body: RegisterSafeDTO): Promise<SafenetSafeDTO> {
    const safe = await this.safenetService.registerSafe(body)
    return safe
  }

  @Get('/safes/:chainId/:safe')
  async get(
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<SafenetSafeDTO> {
    const safe = await this.safenetService.getSafe(chainId, safeAddress)
    return safe
  }

  @Get('/balances/:chainId/:safe')
  async balances(
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<BalanceDTO> {
    const balance = await this.safenetService.getBalance(chainId, safeAddress)
    return balance
  }

  @Post('/tx/simulate/:chainId')
  @HttpCode(HttpStatus.OK)
  //@UsePipes(new ZodValidationPipe(MultisigTransactionSchema))
  async simulate(
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Body()
    body: any /* change me */
  ): Promise<SimulationResultDTO> {
    const srcChainId = this.configService.getOrThrow<number[]>('chains.sources')!.at(0)! // single source chain
    const data = await this.safenetMultisigTxParser.parse({ srcChainId, destChainId: chainId, tx: body })
    return this.safenetService.runGuaranteeChecks(data)
  }

  /**
   * This is an endpoint to facilitate e2e tests and trigger the scheduler
   * TODO: Should be using a `DevOnlyGuard` (see https://github.com/nestjs/nest/issues/10700#issuecomment-1346823401)
   */
  @Post('/findAndExecutePendingMultisigTransactions')
  @HttpCode(HttpStatus.OK)
  async findAndExecutePendingMultisigTransactions(): Promise<{ count: number }> {
    const count = await this.safenetScheduler.findAndExecutePendingMultisigTransactions()
    return { count }
  }
  @Post('/settleProcessingSafenetTransactions')
  @HttpCode(HttpStatus.OK)
  async settleProcessingSafenetTransactions(): Promise<{ count: number }> {
    const count = await this.safenetScheduler.settleProcessingSafenetTransactions()
    return { count }
  }
}
