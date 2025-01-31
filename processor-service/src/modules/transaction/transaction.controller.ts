import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { ChainIdPipe, zc } from '@safe-global/safenet-nestjs-shared'
import { zodToOpenAPI, ZodValidationPipe } from 'nestjs-zod'
import { Hash, zeroAddress } from 'viem'
import { z } from 'zod'

import { SimulationResultDTO, simulationResultDTOSchema, SimulationResultStatus } from './dto/simulation.dto'
import { TransactionDetailsDTO, transactionDetailsSchema } from './dto/transaction-details.dto'
import { TransactionMultisigTxParser } from './transaction.multisigtx.parser'
import { TransactionScheduler } from './transaction.scheduler'
import { TransactionService } from './transaction.service'

@Controller('tx')
@ApiTags('Transactions')
export class TransactionController {
  constructor(
    @Inject(TransactionService)
    private readonly transactionService: TransactionService,
    @Inject(TransactionScheduler)
    private readonly transactionScheduler: TransactionScheduler,
    @Inject(TransactionMultisigTxParser)
    private readonly transactionMultisigTxParser: TransactionMultisigTxParser,
    @Inject(ConfigService)
    private readonly configService: ConfigService
  ) {}

  @ApiOperation({ summary: 'Simulate a multisig transaction against Safenet guarantees' })
  @ApiParam({
    name: 'chainId',
    description: 'The chain ID',
    schema: zodToOpenAPI(z.number())
  })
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
  @Post('/simulate/:chainId')
  @HttpCode(HttpStatus.OK)
  //@UsePipes(new ZodValidationPipe(MultisigTransactionSchema)) /* change me */
  async simulate(
    @Param('chainId', ChainIdPipe) chainId: number,
    @Body()
    body: any /* change me */
  ): Promise<SimulationResultDTO> {
    return this.transactionService.runGuaranteeChecks(body.safe, chainId, body)
  }

  @Get('/details/:chainId/:safeTxHash')
  @ApiResponse({
    schema: zodToOpenAPI(transactionDetailsSchema),
    description:
      'Safenet processor transaction details. Contains infos on the transaction execution and settlement status.'
  })
  @ApiOperation({ summary: 'Returns Safenet Processor transaction details' })
  async getTransactionByHash(
    @Param('chainId', ChainIdPipe) chainId: number,
    @Param('safeTxHash', new ZodValidationPipe(zc.hash())) safeTxHash: Hash
  ): Promise<TransactionDetailsDTO> {
    return this.transactionService.getTransactionByHash(chainId, safeTxHash)
  }

  /**
   * This is an endpoint to facilitate e2e tests and trigger the scheduler
   * TODO: Should be using a `DevOnlyGuard` (see https://github.com/nestjs/nest/issues/10700#issuecomment-1346823401)
   */
  @ApiOperation({ summary: 'Find and execute pending multisig transactions' })
  @Post('/findAndEnqueuePendingMultisigTransactionsForExecution')
  @HttpCode(HttpStatus.OK)
  async findAndEnqueuePendingMultisigTransactionsForExecution(): Promise<void> {
    await this.transactionScheduler.findAndEnqueuePendingMultisigTransactionsForExecution()
  }
}
