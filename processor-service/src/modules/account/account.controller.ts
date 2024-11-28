import { Controller, Get, Inject, Param } from '@nestjs/common'
import { AccountService } from './account.service'
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zodToOpenAPI, ZodValidationPipe } from 'nestjs-zod'
import { zc } from '../../libs/validation/zod.custom'
import { SafenetSafeDTO, SafenetSafeDTOSchema } from './dto/safenet-safe.dto'
import { Address, zeroAddress } from 'viem'

@Controller('account')
@ApiTags('Account')
export class AccountController {
  constructor(
    @Inject(AccountService)
    private readonly accountService: AccountService
  ) {}

  @ApiOperation({ summary: 'Get a Safenet account' })
  @ApiParam({ name: 'chainId', description: 'The chain ID', schema: zodToOpenAPI(zc.chain()) })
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
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<SafenetSafeDTO> {
    const safe = await this.accountService.getSafe(chainId, safeAddress)
    return safe
  }
}
