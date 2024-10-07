import { Body, Controller, HttpCode, HttpStatus, Inject, Param, Post } from '@nestjs/common'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import { JSONRPCService } from './json-rpc.service'
import { JSONRPCBodyDTO, JSONRPCBodyDTOSchema } from './dto/json-rpc.request.dto'
import { JSONRPCResponseDTO } from './dto/json-rpc.response.dto'
import { zc } from '../../libs/validation/zod.custom'

@Controller('/jsonrpc')
export class JSONRPCController {
  constructor(
    @Inject(JSONRPCService)
    private readonly jsonrpcService: JSONRPCService
  ) {}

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
