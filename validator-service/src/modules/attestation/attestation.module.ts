import { Module } from '@nestjs/common'
import { EthereumModule } from '@safe-global/safenet-nestjs-shared'

import { PersistenceModule } from '../persistence/persistence.module'
import { AttestationEventsListener } from './attestation.events-listener'

@Module({
  imports: [PersistenceModule, EthereumModule],
  providers: [AttestationEventsListener],
  controllers: [],
  exports: []
})
export class AttestationModule {}
