import { Body, Controller, Get, Inject, Injectable, Param, Post, Render } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { ApiBody, ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger'
import { InjectRepository } from '@nestjs/typeorm'
import { zc } from '@safe-global/safenet-nestjs-shared'
import { zodToOpenAPI } from 'nestjs-zod'
import { Repository } from 'typeorm'
import { Address, formatUnits, Hex, recoverMessageAddress } from 'viem'
import { z } from 'zod'

import { EthereumERC20Service } from '../../../../libs/ethereum/ethereum.erc20.service'
import { Token } from '../../../../libs/types'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { SimulationResult } from '../../dto/simulation.dto'
import { GuaranteeCheck } from '../guarantee.check'
import {
  InvalidRecipientSignatureError,
  RecipientSignatureAlreadyStoredError,
  RecipientSignatureRequestAlreadyExistsError,
  RecipientSignatureRequestNotFoundError
} from './guarantee.check.recipientsignature.error'
import { RecipientSignatureRequestEntity } from './recipientsignature.request.entity'

@Injectable()
@ApiTags('Guarantees')
@Controller('/guarantee/recipient_signature')
export class RecipientSignatureGuaranteeCheck extends GuaranteeCheck {
  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService,
    @InjectRepository(RecipientSignatureRequestEntity)
    private repository: Repository<RecipientSignatureRequestEntity>,
    @Inject(EthereumERC20Service)
    private readonly ethereumERC20Service: EthereumERC20Service
  ) {
    super('recipient_signature')
  }

  ////////////////////////////////////////////
  // Internal methods

  private async createRequest({
    safe,
    chainId,
    message,
    recipient,
    token,
    amount
  }: {
    safe: Address
    chainId: number
    message: Hex
    recipient: Address
    token: Token
    amount: bigint
  }): Promise<RecipientSignatureRequestEntity> {
    const existingRequest = await this.getRequestByMessage(message)
    if (existingRequest) {
      throw new RecipientSignatureRequestAlreadyExistsError(existingRequest.id)
    }
    const entity = await this.repository.save({
      safe,
      chainId,
      message,
      recipient,
      token,
      amount
    })
    return entity
  }

  private async getRequestById(id: string): Promise<RecipientSignatureRequestEntity> {
    const request = await this.repository.findOne({ where: { id } })
    if (!request) {
      throw new RecipientSignatureRequestNotFoundError(id)
    }
    return request
  }

  private async getRequestByMessage(message: Hex): Promise<RecipientSignatureRequestEntity | undefined> {
    const request = await this.repository.findOne({ where: { message } })
    if (request) {
      return request
    }
  }

  private async addSignature(id: string, signature: Hex): Promise<RecipientSignatureRequestEntity> {
    await this.repository.update(id, { signature })
    return this.getRequestById(id)
  }

  ////////////////////////////////////////////
  // Controllers endpoints

  @Get('/:id')
  @ApiOperation({ summary: 'Get a recipient signature request (rendered as HTML)' })
  @ApiParam({ name: 'id', description: 'The ID of the recipient signature request' })
  @Render('request_signature')
  async getRequest(@Param('id') id: string): Promise<any> {
    // Get the request
    const request = await this.getRequestById(id)

    // Get additional info
    const chainShortName = this.configService.getOrThrow(`short_names.${request.chainId}`)
    const tokenAddress = this.configService.getOrThrow(`tokens.${request.token}.${request.chainId}`)
    const { decimals } = await this.ethereumERC20Service.getToken({ chainId: request.chainId, token: tokenAddress })

    // Return info for the template
    return {
      ...request,
      chainShortName,
      tokenAddress,
      amountFormatted: formatUnits(request.amount, decimals),
      submitUrl: `${this.configService.getOrThrow('url')}/api/v1/guarantee/recipient_signature/${request.id}`
    }
  }

  @ApiOperation({ summary: 'Store a recipient signature' })
  @ApiParam({ name: 'id', description: 'The ID of the recipient signature request' })
  @ApiBody({
    schema: zodToOpenAPI(z.object({ signature: zc.hex() })),
    examples: { default: { value: { signature: '0x...' } } }
  })
  @ApiResponse({ status: 200, description: 'The recipient signature has been stored' })
  @Post('/:id')
  async storeSignature(@Param('id') id: string, @Body() body: { signature: Hex }): Promise<void> {
    // Get the request
    const request = await this.getRequestById(id)

    if (request.signature) {
      throw new RecipientSignatureAlreadyStoredError(id)
    }

    // Recover the signer
    const recoveredAddress = await recoverMessageAddress({
      message: { raw: request.message },
      signature: body.signature
    })

    // Check the signer against the expected recipient
    if (recoveredAddress !== request.recipient) {
      throw new InvalidRecipientSignatureError(recoveredAddress, request.recipient)
    }

    // Store the signature
    await this.addSignature(id, body.signature)
  }

  ////////////////////////////////////////////
  // Check

  async check(request: ExecTransactionDTO): Promise<SimulationResult> {
    const { safeTxHash, dataDecoded } = request.safeTx

    if (dataDecoded.method !== 'transfer') {
      return this.skipped()
    }

    // Extract token, recipient & amount
    const { symbol } = await this.ethereumERC20Service.getToken({ chainId: request.chainId, token: request.safeTx.to })
    const recipient = dataDecoded.parameters[0].value
    const amount = dataDecoded.parameters[1].value

    // Get or Create a signature request
    let signatureRequest = await this.getRequestByMessage(safeTxHash)
    if (!signatureRequest) {
      signatureRequest = await this.createRequest({
        safe: request.safe,
        chainId: request.chainId,
        recipient,
        message: request.safeTx.safeTxHash,
        token: symbol,
        amount
      })
    }

    if (!signatureRequest.signature) {
      const link = `${this.configService.getOrThrow('url')}/api/v1/guarantee/recipient_signature/${signatureRequest.id}`
      return this.pending({ link, id: signatureRequest.id })
    }

    return this.success()
  }
}
