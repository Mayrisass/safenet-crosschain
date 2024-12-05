import { Get, Param } from '@nestjs/common'
import { Controller } from '@nestjs/common'
import { Inject } from '@nestjs/common'
import { ApiOperation, ApiResponse } from '@nestjs/swagger'
import { ApiParam } from '@nestjs/swagger'
import { ApiTags } from '@nestjs/swagger'
import { ZodValidationPipe } from 'nestjs-zod'
import { zodToOpenAPI } from 'nestjs-zod'
import { Address } from 'viem'

import { zc } from '../../libs/validation/zod.custom'
import { BalanceService } from './balance.service'
import { BalanceDTO } from './dto/balance.dto'
import { BalanceDTOSchema } from './dto/balance.dto'

@Controller('balances')
@ApiTags('Balances')
export class BalanceController {
  constructor(
    @Inject(BalanceService)
    private readonly balanceService: BalanceService
  ) {}

  @ApiOperation({ summary: 'Get a safenet balance' })
  @ApiParam({ name: 'safe', description: 'The Safe address', schema: zodToOpenAPI(zc.address()) })
  @ApiResponse({
    status: 200,
    description: 'Returns a Safenet balance',
    schema: zodToOpenAPI(BalanceDTOSchema),
    example: {
      '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238': 1000000000000000000000000n,
      '0xB4F1737Af37711e9A5890D9510c9bB60e170CB0D': 2000000000000000000000000n
    }
  })
  @Get('/:safe')
  async balances(
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<BalanceDTO> {
    const balance = await this.balanceService.getBalance(safeAddress)
    return balance
  }
}
