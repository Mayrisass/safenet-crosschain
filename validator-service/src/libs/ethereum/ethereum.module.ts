import { Module } from '@nestjs/common'
import { TypeOrmModule } from '@nestjs/typeorm'

import { EthereumERC20Service } from './ethereum.erc20.service'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'
import { EthereumEventListenerService } from './ethereum.eventslistener.service'
import { EthereumService } from './ethereum.service'

@Module({
  imports: [TypeOrmModule.forFeature([EventsListenerEntity])],
  providers: [EthereumService, EthereumERC20Service, EthereumEventListenerService],
  controllers: [],
  exports: [EthereumService, EthereumERC20Service, EthereumEventListenerService]
})
export class EthereumModule {}
