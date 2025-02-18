import { Get, Param } from '@nestjs/common'
import { Controller } from '@nestjs/common'
import { Inject } from '@nestjs/common'
import { ApiOperation, ApiResponse } from '@nestjs/swagger'
import { ApiParam } from '@nestjs/swagger'
import { ApiTags } from '@nestjs/swagger'
import { zc } from '@safe-global/safenet-nestjs-shared'
import { ZodValidationPipe, zodToOpenAPI } from 'nestjs-zod'
import { Address } from 'viem'

import { BalanceService } from './balance.service'
import { BalanceDTOSchema } from './dto/balance.dto'
import { BalanceDTO } from './dto/balance.dto'

@Controller('balances')
@ApiTags('Balances')
export class BalanceController {
  constructor(
    @Inject(BalanceService)
    private readonly balanceService: BalanceService
  ) {}

  @ApiOperation({ summary: 'Get a safenet balance' })
  @ApiParam({ name: 'handle', description: 'The Account handle', schema: zodToOpenAPI(zc.address()) })
  @ApiResponse({
    status: 200,
    description: 'Returns a Safenet balance',
    schema: zodToOpenAPI(BalanceDTOSchema),
    example: {
      '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238': 1000000000000000000000000n,
      '0xB4F1737Af37711e9A5890D9510c9bB60e170CB0D': 2000000000000000000000000n
    }
  })
  @Get('/:handle')
  async balances(
    @Param('handle', new ZodValidationPipe(zc.address()))
    handle: Address
  ): Promise<BalanceDTO> {
    const balance = await this.balanceService.getUserBalance(handle)
    return balance
  }
}
