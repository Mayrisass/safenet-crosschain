import { Module } from '@nestjs/common'
import { EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { AttestationService } from './attestation.service'

@Module({
  imports: [PersistenceModule, EthereumModule],
  providers: [AttestationService],
  controllers: [],
  exports: []
})
export class AttestationModule {}
