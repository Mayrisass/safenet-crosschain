import { Module } from '@nestjs/common'
import { SafenetService } from './safenet.service'
import { SafenetController } from './safenet.controller'
import { PersistenceModule } from '../persistence/persistence.module'
import { EthereumModule } from '../../libs/ethereum/ethereum.module'
import { SafeModule } from '../../libs/safe/safe.module'
import { SafenetScheduler } from './safenet.scheduler'
import { SafenetMultisigTxParser } from './safenet.multisigtx.parser'
import { NoDelegateCallGuaranteeCheck } from './guarantee/guarantee.check.nodelegatecall'
import { RecipientSignatureGuaranteeCheck } from './guarantee/guarantee.check.recipientsignature'
import { NoContractRecipientGuaranteeCheck } from './guarantee/guarantee.check.nocontractrecipient'

@Module({
  imports: [PersistenceModule, EthereumModule, SafeModule],
  providers: [
    SafenetService,
    SafenetScheduler,
    SafenetMultisigTxParser,
    NoContractRecipientGuaranteeCheck,
    NoDelegateCallGuaranteeCheck,
    RecipientSignatureGuaranteeCheck
  ],
  controllers: [SafenetController],
  exports: [SafenetService]
})
export class SafenetModule {}
