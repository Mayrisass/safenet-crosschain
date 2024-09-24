import { Module } from '@nestjs/common'
import { EthereumService } from './ethereum.service'
import { EthereumERC20Service } from './ethereum.erc20.service'

@Module({
  imports: [],
  providers: [EthereumService, EthereumERC20Service],
  controllers: [],
  exports: [EthereumService, EthereumERC20Service]
})
export class EthereumModule {}
