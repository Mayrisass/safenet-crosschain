import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post } from '@nestjs/common'
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zodToOpenAPI } from 'nestjs-zod'

import { zc } from '../../libs/validation/zod.custom'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import { JSONRPCBodyDTO, JSONRPCBodyDTOSchema } from './dto/json-rpc.request.dto'
import { JSONRPCResponseDTO, JSONRPCResponseDTOSchema } from './dto/json-rpc.response.dto'
import { JSONRPCService } from './json-rpc.service'

@ApiTags('JSON-RPC')
@Controller('/jsonrpc')
export class JSONRPCController {
  constructor(
    @Inject(JSONRPCService)
    private readonly jsonrpcService: JSONRPCService
  ) {}

  @ApiOperation({ summary: 'Process a JSON-RPC request' })
  @ApiParam({ name: 'chainId', description: 'The chain ID', schema: zodToOpenAPI(zc.chain()) })
  @ApiBody({
    schema: zodToOpenAPI(JSONRPCBodyDTOSchema),
    examples: {
      default: {
        value: {
          method: 'eth_getTransactionCount',
          params: ['0x0000000000000000000000000000000000000001', 'latest'],
          id: 17,
          jsonrpc: '2.0'
        }
      },
      multiple: {
        value: [
          {
            method: 'eth_getTransactionCount',
            params: ['0x0000000000000000000000000000000000000001', 'latest'],
            id: 17,
            jsonrpc: '2.0'
          },
          {
            method: 'eth_getBlockByNumber',
            params: ['latest', false],
            id: 18,
            jsonrpc: '2.0'
          }
        ]
      }
    }
  })
  @ApiResponse({
    status: 200,
    description: 'The JSON-RPC request has been processed',
    schema: zodToOpenAPI(JSONRPCResponseDTOSchema),
    example: {
      value: { id: 17, jsonrpc: '2.0', result: '0x9' }
    }
  })
  @Post('/:chainId')
  @HttpCode(HttpStatus.OK)
  async onRequest(
    @Param('chainId', new ZodValidationPipe(zc.chain()))
    chainId: number,
    @Body(new ZodValidationPipe(JSONRPCBodyDTOSchema))
    body: JSONRPCBodyDTO
  ): Promise<JSONRPCResponseDTO> {
    if (Array.isArray(body)) {
      //TODO: Potentially a risk of reaching a rate limit (use `axios-rate-limit` or batching)
      return Promise.all(body.map((b) => this.jsonrpcService.onRequest(chainId, b)))
    } else {
      return this.jsonrpcService.onRequest(chainId, body)
    }
  }
}
