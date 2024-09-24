import { Body, Controller, Inject, Post, UsePipes } from '@nestjs/common'
import { ZodValidationPipe } from '../../libs/validation/zod.validation.pipe'
import { SafenetService } from './safenet.service'
import { ExecTransactionDTO, execTransactionDTOSchema } from './dto/exectransaction.dto'
import { SafenetTransactionEntity } from '../transaction/entity/safenet-transaction.entity'

@Controller('/')
export class SafenetController {
  constructor(
    @Inject(SafenetService)
    private readonly safenetService: SafenetService
  ) {}

  @Post('/tx')
  @UsePipes(new ZodValidationPipe(execTransactionDTOSchema))
  async executeTx(@Body() body: ExecTransactionDTO): Promise<SafenetTransactionEntity> {
    const transaction = await this.safenetService.execSafenetTransaction(body)
    return transaction
  }
}
