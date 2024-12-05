import { Module } from '@nestjs/common'

import { QueueManager } from './queue.manager'

@Module({
  imports: [],
  providers: [QueueManager],
  controllers: [],
  exports: [QueueManager]
})
export class QueueModule {}
