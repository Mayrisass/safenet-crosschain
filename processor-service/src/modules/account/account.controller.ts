import { Controller, Get, Inject, Param } from '@nestjs/common'
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zc } from '@safe-global/safenet-nestjs-shared'
import { zodToOpenAPI, ZodValidationPipe } from 'nestjs-zod'
import { Address, zeroAddress } from 'viem'

import { AccountService } from './account.service'
import { SafenetAccountDTO, SafenetAccountDTOSchema } from './dto/safenet-account.dto'

@Controller('account')
@ApiTags('Account')
export class AccountController {
  constructor(
    @Inject(AccountService)
    private readonly accountService: AccountService
  ) {}

  @ApiOperation({ summary: 'Get a Safenet account' })
  @ApiParam({ name: 'handle', description: 'The Account handle', schema: zodToOpenAPI(zc.address()) })
  @ApiResponse({
    status: 200,
    description: 'Returns a Safenet account',
    schema: zodToOpenAPI(SafenetAccountDTOSchema),
    example: {
      handle: zeroAddress,
      safes: [
        {
          chainId: 1,
          address: zeroAddress,
          guard: zeroAddress
        }
      ],
      guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
    }
  })
  @Get('/:handle')
  async getAccount(
    @Param('handle', new ZodValidationPipe(zc.address()))
    handle: Address
  ): Promise<SafenetAccountDTO> {
    const account = await this.accountService.getAccountByHandle(handle)
    return account
  }
}
