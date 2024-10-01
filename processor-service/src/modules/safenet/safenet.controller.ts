import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Post,
  UsePipes
} from '@nestjs/common'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import { SafenetService } from './safenet.service'
import { SafenetSafeEntity } from '../persistence/entity/safenet-safe.entity'
import { RegisterSafeDTO, registerSafeDTOSchema } from './dto/registersafe.dto'
import { Address } from 'viem'
import { SafenetScheduler } from './safenet.scheduler'
import { supportedDestinationChains, supportedSourceChains } from '../../libs/config/config.static'
import { zc } from '../../libs/validation/zod.custom'
import { BalanceDTO } from './dto/balance.dto'

@Controller('/safenet')
export class SafenetController {
  constructor(
    @Inject(SafenetService)
    private readonly safenetService: SafenetService,
    @Inject(SafenetScheduler)
    private readonly safenetScheduler: SafenetScheduler
  ) {}

  @Post('/register')
  @UsePipes(new ZodValidationPipe(registerSafeDTOSchema))
  async register(@Body() body: RegisterSafeDTO): Promise<SafenetSafeEntity> {
    const safe = await this.safenetService.registerSafe(body)
    return safe
  }

  @Get('/safes/:chainId/:safe')
  async get(
    @Param('chainId', new ParseIntPipe(), new ZodValidationPipe(supportedSourceChains))
    chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address())) safeAddress: Address
  ): Promise<SafenetSafeEntity> {
    const safe = await this.safenetService.getSafe(chainId, safeAddress)
    return safe
  }

  @Get('/balances/:chainId/:safe')
  async balances(
    @Param('chainId', new ParseIntPipe(), new ZodValidationPipe(supportedDestinationChains))
    chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address())) safeAddress: Address
  ): Promise<BalanceDTO> {
    const balance = await this.safenetService.getBalance(chainId, safeAddress)
    return balance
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
