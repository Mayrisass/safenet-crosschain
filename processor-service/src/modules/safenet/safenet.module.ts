import { Module } from '@nestjs/common'
import { SafenetService } from './safenet.service'
import { SafenetController } from './safenet.controller'
import { PersistenceModule } from '../persistence/persistence.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { SafeModule } from '../../libs/safe/safe.module'
import { SafenetScheduler } from './safenet.scheduler'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { NoDelegateCallGuaranteeCheck } from './guarantee/nodelegatecall/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/recipientsignature/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/nocontractrecipient/guarantee.check.nocontractrecipient'
import { TypeOrmModule } from '@nestjs/typeorm'
import { RecipientSignatureRequestEntity } from './guarantee/recipientsignature/recipientsignature.request.entity'
import { RelayerModule } from '../relayer/relayer.module'

@Module({
  imports: [
    PersistenceModule,
    EthereumModule,
    SafeModule,
    RelayerModule,
    TypeOrmModule.forFeature([RecipientSignatureRequestEntity])
  ],
  providers: [
    SafenetService,
    SafenetScheduler,
    SafenetMultisigTxParser,
    NoContractRecipientGuaranteeCheck,
    NoDelegateCallGuaranteeCheck,
    RecipientSignatureGuaranteeCheck
  ],
  controllers: [SafenetController, RecipientSignatureGuaranteeCheck],
  exports: [SafenetService]
})
export class SafenetModule {}
