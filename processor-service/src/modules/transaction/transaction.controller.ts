import { Body, Controller, Get, HttpCode, HttpStatus, Inject, Param, Post } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { ChainIdPipe, zc } from '@safe-global/safenet-nestjs-shared'
import { zodToOpenAPI, ZodValidationPipe } from 'nestjs-zod'
import { Hash, padHex, zeroAddress } from 'viem'
import { z } from 'zod'

import {
  SimulationRequestDTO,
  simulationRequestDTOSchema,
  SimulationResultDTO,
  simulationResultDTOSchema
} from './dto/simulation.dto'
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
    schema: zodToOpenAPI(
      z.object({
        safe: zc.address(),
        safeTxHash: zc.hash()
      })
    ),
    examples: {
      default: {
        value: {
          safe: zeroAddress,
          safeTxHash: padHex('0x1')
        }
      }
    }
  })
  @ApiResponse({
    status: 200,
    description: 'Returns the simulation result',
    schema: zodToOpenAPI(simulationResultDTOSchema),
    example: {
      simulation: {
        id: '0000-1234-5678-0000',
        status: true
      },
      transaction: {}
    }
  })
  @Post('/simulate/:chainId')
  @HttpCode(HttpStatus.OK)
  async simulate(
    @Param('chainId', ChainIdPipe) chainId: number,
    @Body(new ZodValidationPipe(simulationRequestDTOSchema)) body: SimulationRequestDTO
  ): Promise<SimulationResultDTO> {
    const result = await this.transactionService.execSafenetTransaction(
      {
        chainId,
        safe: body.safe,
        safeTxHash: body.safeTxHash
      },
      {
        dryRun: true
      }
    )
    return result as SimulationResultDTO
  }

  @Get('/details/:chainId/:safeTxHash')
  @ApiParam({
    name: 'chainId',
    description: 'The chain where the Safe transaction exists',
    schema: zodToOpenAPI(zc.address())
  })
  @ApiParam({
    name: 'safeTxHash',
    description: 'The safeTxHash of the transaction',
    schema: zodToOpenAPI(zc.address())
  })
  @ApiOperation({ summary: 'Get Safenet transaction details by safeTxHash' })
  @ApiResponse({
    schema: zodToOpenAPI(transactionDetailsSchema),
    description:
      'Safenet processor transaction details. Contains infos on the transaction execution and settlement status.'
  })
  @ApiOperation({ summary: 'Returns Safenet Processor transaction details' })
  async getTransactionBySafeTxHash(
    @Param('chainId', ChainIdPipe) chainId: number,
    @Param('safeTxHash', new ZodValidationPipe(zc.hash())) safeTxHash: Hash
  ): Promise<TransactionDetailsDTO> {
    return this.transactionService.getTransactionByHash(chainId, safeTxHash)
  }

  @Get('/settlement/:chainId/:settlementTxHash/details')
  @ApiParam({
    name: 'settlementTxHash',
    description: 'The transaction hash of the settlement execution transaction',
    schema: zodToOpenAPI(zc.address())
  })
  @ApiOperation({ summary: 'Get Safenet transaction details by settlementTxHash' })
  @ApiResponse({
    schema: zodToOpenAPI(transactionDetailsSchema),
    description:
      'Safenet processor transaction details. Contains infos on the transaction execution and settlement status.'
  })
  @ApiOperation({ summary: 'Returns Safenet Processor transaction details' })
  async getTransactionBySettlementTxHash(
    @Param('chainId', ChainIdPipe) chainId: number,
    @Param('settlementTxHash', new ZodValidationPipe(zc.hash())) settlementTxHash: Hash
  ): Promise<TransactionDetailsDTO> {
    return this.transactionService.getTransactionBySettlementTxHash(chainId, settlementTxHash)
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
