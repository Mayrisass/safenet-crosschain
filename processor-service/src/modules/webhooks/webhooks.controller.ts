import { Body, Controller, HttpCode, HttpStatus, Inject, Logger, Post, UseGuards, UsePipes } from '@nestjs/common'
import { ApiBody, ApiHeader, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zodToOpenAPI } from 'nestjs-zod'
import { zeroAddress } from 'viem'

import { BasicAuthGuard } from '../../libs/guard/guard.basicauth'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import {
  NewConfirmationEventDTO,
  PendingMultisigTxEventDTO,
  WebhookAllEventDTO,
  WebhookAllEventDTOSchema
} from './dto/webhooks.event.dto'
import { WebhooksService } from './webhooks.service'

@Controller('webhooks')
export class WebhooksController {
  private logger: Logger = new Logger(WebhooksController.name)

  constructor(
    @Inject(WebhooksService)
    private readonly webhooksService: WebhooksService
  ) {}

  @ApiTags('WebHooks')
  @ApiOperation({ summary: 'Handle webhooks from Safe Events Service' })
  @ApiHeader({
    name: 'Authorization',
    description: 'Basic Auth credentials',
    required: true
  })
  @ApiBody({
    schema: zodToOpenAPI(WebhookAllEventDTOSchema),
    examples: {
      PENDING_MULTISIG_TRANSACTION: {
        value: {
          address: zeroAddress,
          type: 'PENDING_MULTISIG_TRANSACTION',
          safeTxHash: '0x1234567...89abcdef',
          chainId: 1
        }
      },
      NEW_CONFIRMATION: {
        value: {
          address: zeroAddress,
          type: 'NEW_CONFIRMATION',
          safeTxHash: '0x1234567...89abcdef',
          owner: zeroAddress,
          chainId: 1
        }
      }
    }
  })
  @ApiResponse({
    status: HttpStatus.ACCEPTED,
    description: 'Accepted'
  })
  @ApiResponse({
    status: HttpStatus.UNAUTHORIZED,
    description: 'Unauthorized'
  })
  @Post()
  // Enable Basic Authentication for the endpoint
  // See: https://github.com/safe-global/safe-events-service?tab=readme-ov-file#how-to-integrate-with-the-service
  // > Configuring HTTP Basic Auth in your endpoint is recommended so a malicious user cannot post fake events to your service.
  @UseGuards(BasicAuthGuard)
  @UsePipes(new ZodValidationPipe(WebhookAllEventDTOSchema))
  @HttpCode(HttpStatus.ACCEPTED)
  async handleWebhook(@Body() body: WebhookAllEventDTO): Promise<void> {
    this.logger.debug({ msg: 'Received webhook', body })

    switch (body.type) {
      case 'NEW_CONFIRMATION':
        await this.webhooksService.handleNewConfirmation(body as NewConfirmationEventDTO)
        break
      case 'PENDING_MULTISIG_TRANSACTION':
        await this.webhooksService.handlePendingMultisigTx(body as PendingMultisigTxEventDTO)
        break
      default:
        this.logger.debug({ msg: 'Unsupported webhook event type', type: body.type })
    }
  }
}
