import { Module } from '@nestjs/common'
import { EthereumService } from './ethereum.service'
import { EthereumERC20Service } from './ethereum.erc20.service'
import { EthereumEventListenerService } from './ethereum.eventslistener.service'
import { TypeOrmModule } from '@nestjs/typeorm'
import { EventsListenerEntity } from './ethereum.eventslistener.entity'

@Module({
  imports: [TypeOrmModule.forFeature([EventsListenerEntity])],
  providers: [EthereumService, EthereumERC20Service, EthereumEventListenerService],
  controllers: [],
  exports: [EthereumService, EthereumERC20Service, EthereumEventListenerService]
})
export class EthereumModule {}
