import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { ExecTransactionDTO } from '../safenet/dto/exectransaction.dto'
import { Address, Hash } from 'viem'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TransactionNotFoundException } from './transaction.error'

@Injectable()
export class TransactionService {
  private logger: Logger = new Logger(TransactionService.name)

  constructor(
    @InjectRepository(SafenetTransactionEntity)
    private repository: Repository<SafenetTransactionEntity>
  ) {}

  async add(request: ExecTransactionDTO, processor: Address, executionHash: Hash): Promise<SafenetTransactionEntity> {
    const entity = this.repository.save({
      ...request,
      processor,
      executionHash,
      status: 'PROCESSING'
    })
    return entity
  }

  async read(id: string): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOneBy({ id })
    if (!tx) {
      throw new TransactionNotFoundException(id)
    }
    return tx
  }
}
