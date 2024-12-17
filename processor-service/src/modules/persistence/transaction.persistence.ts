import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Hash } from 'viem'

import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TransactionNotFoundException } from './persistence.error'

@Injectable()
export class TransactionPersistence {
  private logger: Logger = new Logger(TransactionPersistence.name)

  constructor(
    @InjectRepository(SafenetTransactionEntity)
    private repository: Repository<SafenetTransactionEntity>
  ) {}

  async store(request: ExecTransactionDTO): Promise<SafenetTransactionEntity> {
    const entity = await this.repository.save(request)
    return entity
  }

  async getById(id: string): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOne({
      where: { id },
      relations: { safeTx: true, spends: true, debits: true, records: true }
    })
    if (!tx) {
      throw new TransactionNotFoundException({ id })
    }
    return tx
  }

  async getBySafeTxHash(chainId: number, safeTxHash: Hash): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOne({
      where: { chainId, safeTx: { safeTxHash } },
      relations: { safeTx: true, spends: true, debits: true, records: true }
    })
    if (!tx) {
      throw new TransactionNotFoundException({ chainId, safeTx: { safeTxHash } })
    }
    return tx
  }
}
