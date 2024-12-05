import { Module } from '@nestjs/common'

import { TransactionModule } from '../transaction/transaction.module'
import { WebhooksController } from './webhooks.controller'
import { WebhooksService } from './webhooks.service'

@Module({
  imports: [TransactionModule],
  providers: [WebhooksService],
  controllers: [WebhooksController],
  exports: []
})
export class WebhooksModule {}
