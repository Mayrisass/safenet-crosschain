import { Controller, Get, Inject, Param } from '@nestjs/common'
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { ChainIdPipe } from '@safe-global/safenet-nestjs-shared'
import { zc } from '@safe-global/safenet-nestjs-shared'
import { zodToOpenAPI, ZodValidationPipe } from 'nestjs-zod'
import { Address, zeroAddress } from 'viem'
import { z } from 'zod'

import { AccountService } from './account.service'
import { SafenetSafeDTO, SafenetSafeDTOSchema } from './dto/safenet-safe.dto'

@Controller('account')
@ApiTags('Account')
export class AccountController {
  constructor(
    @Inject(AccountService)
    private readonly accountService: AccountService
  ) {}

  @ApiOperation({ summary: 'Get a Safenet account' })
  @ApiParam({ name: 'chainId', description: 'The chain ID', schema: zodToOpenAPI(z.number()) })
  @ApiParam({ name: 'safe', description: 'The Safe address', schema: zodToOpenAPI(zc.address()) })
  @ApiResponse({
    status: 200,
    description: 'Returns a Safenet account',
    schema: zodToOpenAPI(SafenetSafeDTOSchema),
    example: {
      safe: zeroAddress,
      guard: zeroAddress,
      chainId: 1,
      guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
    }
  })
  @Get('/:chainId/:safe')
  async getAccount(
    @Param('chainId', ChainIdPipe) chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<SafenetSafeDTO> {
    const safe = await this.accountService.getSafe(chainId, safeAddress)
    return safe
  }
}
