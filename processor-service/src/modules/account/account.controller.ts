import { Body, Controller, Get, HttpStatus, Inject, Param, Post, Query, Res } from '@nestjs/common'
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zc } from '@safe-global/safenet-nestjs-shared'
import { Response } from 'express'
import { zodToOpenAPI, ZodValidationPipe } from 'nestjs-zod'
import { Address, zeroAddress } from 'viem'

import { AccountService } from './account.service'
import {
  DeploySafenetAccountRequestDTO,
  DeploySafenetAccountRequestSchema,
  DeploySafenetAccountResponseSchema,
  SafenetAccountDTO,
  SafenetAccountDTOSchema
} from './dto/safenet-account.dto'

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

  @ApiOperation({ summary: 'Deploy a new Safenet account' })
  @ApiBody({
    schema: zodToOpenAPI(DeploySafenetAccountRequestSchema),
    examples: {
      default: {
        value: {
          account: {
            owners: ['0x0000000000000000000000000000000000000001'],
            threshold: 1
          },
          saltNonce: '0'
        }
      }
    }
  })
  @ApiResponse({
    status: 201,
    description: 'Returns the address and configuration of the new Safenet account',
    schema: zodToOpenAPI(DeploySafenetAccountResponseSchema),
    example: {
      safeAddress: '0x0000000000000000000000000000000000000002',
      safeAccountConfig: {
        owners: ['0x0000000000000000000000000000000000000001'],
        threshold: 1,
        to: '0x0000000000000000000000000000000000000003',
        data: '0x123456',
        fallbackHandler: '0x0000000000000000000000000000000000000004',
        paymentToken: '0x0000000000000000000000000000000000000000',
        payment: 0,
        paymentReceiver: '0x0000000000000000000000000000000000000000'
      },
      saltNonce: '0',
      factoryAddress: '0x0000000000000000000000000000000000000005',
      masterCopy: '0x0000000000000000000000000000000000000006'
    }
  })
  @Post('/deploy')
  async deploySafe(
    @Body(new ZodValidationPipe(DeploySafenetAccountRequestSchema)) requestData: DeploySafenetAccountRequestDTO,
    @Query('dryRun') dryRun = false,
    @Res() response: Response
  ): Promise<void> {
    const result = await this.accountService.addSafeToDeploymentQueue(requestData, { dryRun })
    const status = dryRun ? HttpStatus.OK : HttpStatus.CREATED

    response.status(status).json({
      safeAccountConfig: result.safeAccountConfig,
      safeAddress: result.safeAddress,
      saltNonce: result.saltNonce,
      factoryAddress: result.factoryAddress,
      masterCopy: result.masterCopy,
      safeVersion: result.safeVersion
    })
  }
}
