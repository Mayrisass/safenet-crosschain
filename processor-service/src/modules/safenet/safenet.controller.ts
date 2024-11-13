import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post, UsePipes } from '@nestjs/common'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import { SafenetService } from './safenet.service'
import { RegisterSafeDTO, registerSafeDTOSchema } from './dto/registersafe.dto'
import { Address, zeroAddress } from 'viem'
import { SafenetScheduler } from './safenet.scheduler'
import { zc } from '../../libs/validation/zod.custom'
import { BalanceDTO, BalanceDTOSchema } from './dto/balance.dto'
import { SafenetSafeDTO, SafenetSafeDTOSchema } from './dto/safenet-safe.dto'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { SimulationResultDTO, simulationResultDTOSchema, SimulationResultStatus } from './dto/simulation.dto'
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zodToOpenAPI } from 'nestjs-zod'
import { z } from 'zod'

@Controller()
export class SafenetController {
  constructor(
    @Inject(SafenetService)
    private readonly safenetService: SafenetService,
    @Inject(SafenetScheduler)
    private readonly safenetScheduler: SafenetScheduler,
    @Inject(SafenetMultisigTxParser)
    private readonly safenetMultisigTxParser: SafenetMultisigTxParser
  ) {}

  @ApiTags('Account')
  @ApiOperation({ summary: 'Register a new Safe to Safenet' })
  @ApiBody({
    schema: zodToOpenAPI(registerSafeDTOSchema),
    examples: {
      default: {
        value: {
          safe: zeroAddress,
          chainId: 1,
          guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
        }
      }
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the Safe registered',
    schema: zodToOpenAPI(registerSafeDTOSchema),
    example: {
      safe: zeroAddress,
      guard: zeroAddress,
      chainId: 1,
      guarantees: ['no_delegatecall', 'recipient_signature', 'no_contract_recipient']
    }
  })
  @Post('/account')
  @UsePipes(new ZodValidationPipe(registerSafeDTOSchema))
  async registerAccount(@Body() body: RegisterSafeDTO): Promise<SafenetSafeDTO> {
    const safe = await this.safenetService.registerSafe(body)
    return safe
  }

  @ApiTags('Account')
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
  @Get('/account/:chainId/:safe')
  async getAccount(
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<SafenetSafeDTO> {
    const safe = await this.safenetService.getSafe(chainId, safeAddress)
    return safe
  }

  @ApiTags('Balances')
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
  @Get('/balances/:safe')
  async balances(
    @Param('safe', new ZodValidationPipe(zc.address()))
    safeAddress: Address
  ): Promise<BalanceDTO> {
    const balance = await this.safenetService.getBalance(safeAddress)
    return balance
  }

  @ApiTags('Transactions')
  @ApiOperation({ summary: 'Simulate a multisig transaction against Safenet guarantees' })
  @ApiParam({ name: 'chainId', description: 'The chain ID', schema: zodToOpenAPI(zc.chain()) })
  @ApiBody({
    schema: zodToOpenAPI(z.any()) /* change me */,
    examples: {
      default: {
        value: {
          safe: zeroAddress,
          to: zeroAddress,
          value: '0',
          data: '0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
          operation: 0,
          gasToken: '0x0000000000000000000000000000000000000000',
          safeTxGas: 0,
          baseGas: 0,
          gasPrice: '0',
          refundReceiver: '0x0000000000000000000000000000000000000000',
          nonce: 5,
          submissionDate: '2024-09-24T13:56:30.241579Z',
          modified: '2024-09-24T13:56:30.287748Z',
          safeTxHash: '0x0000000000000000000000000000000000000000000000000000000000000000',
          proposer: '0x0000000000000000000000000000000000000000',
          isExecuted: false,
          origin: 'safenet',
          confirmationsRequired: 1,
          confirmations: [
            {
              owner: '0x0000000000000000000000000000000000000000',
              submissionDate: '2024-09-24T13:56:30.287748Z',
              signature:
                '0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000',
              signatureType: 'ETH_SIGN'
            }
          ],
          trusted: true,
          executionDate: '',
          transactionHash: '',
          dataDecoded: {
            method: 'transfer',
            parameters: [
              {
                name: 'to',
                type: 'address',
                value: '0x0000000000000000000000000000000000000000'
              },
              {
                name: 'amount',
                type: 'uint256',
                value: '10000'
              }
            ]
          }
        }
      }
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the simulation result',
    schema: zodToOpenAPI(simulationResultDTOSchema),
    example: {
      hasError: false,
      hasPending: true,
      results: [
        {
          guarantee: 'no_delegatecall',
          status: SimulationResultStatus.success
        },
        {
          guarantee: 'recipient_signature',
          status: SimulationResultStatus.pending,
          metadata: {
            id: '272b89de-d9b6-4f60-9839-0ac4ec5699df',
            link: 'https://........'
          }
        },
        {
          guarantee: 'no_contract_recipient',
          status: SimulationResultStatus.success
        }
      ]
    }
  })
  @Post('/tx/simulate/:chainId')
  @HttpCode(HttpStatus.OK)
  //@UsePipes(new ZodValidationPipe(MultisigTransactionSchema)) /* change me */
  async simulate(
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Body()
    body: any /* change me */
  ): Promise<SimulationResultDTO> {
    const data = await this.safenetMultisigTxParser.parse({ safe: body.safe, chainId, tx: body })
    return this.safenetService.runGuaranteeChecks(data)
  }

  /**
   * This is an endpoint to facilitate e2e tests and trigger the scheduler
   * TODO: Should be using a `DevOnlyGuard` (see https://github.com/nestjs/nest/issues/10700#issuecomment-1346823401)
   */
  @ApiTags('Transactions')
  @ApiOperation({ summary: 'Find and execute pending multisig transactions' })
  @Post('/tx/findAndExecutePendingMultisigTransactions')
  @HttpCode(HttpStatus.OK)
  async findAndExecutePendingMultisigTransactions(): Promise<{ count: number }> {
    const count = await this.safenetScheduler.findAndExecutePendingMultisigTransactions()
    return { count }
  }

  @ApiTags('Transactions')
  @ApiOperation({ summary: 'Settle processing Safenet transactions' })
  @Post('/tx/settleProcessingSafenetSettlements')
  @HttpCode(HttpStatus.OK)
  async settleProcessingSafenetSettlements(): Promise<{ count: number }> {
    const count = await this.safenetScheduler.settleProcessingSafenetSettlements()
    return { count }
  }
}
