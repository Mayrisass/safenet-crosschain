import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Address, Hash } from 'viem'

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

  async store(request: ExecTransactionDTO, processor: Address, executionHash: Hash): Promise<SafenetTransactionEntity> {
    const entity = await this.repository.save({
      ...request,
      fundsReqAmount: request.fundsRequested?.amount || 0n,
      fundsReqToken: request.fundsRequested?.token || '',
      processor,
      executionHash,
      // SafenetTransactionFundsSettlementEntity
      fundsSettlements: request.fundsSources.map((s) => ({
        chainId: s.chainId,
        amount: s.amount,
        token: request.fundsRequested?.token || ''
      }))
    })
    return entity
  }

  async getById(id: string): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOne({ where: { id }, relations: { fundsSettlements: true } })
    if (!tx) {
      throw new TransactionNotFoundException({ id })
    }
    return tx
  }

  async getBySafeTxHash(chainId: number, safeTxHash: Hash): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOne({ where: { chainId, safeTxHash }, relations: { fundsSettlements: true } })
    if (!tx) {
      throw new TransactionNotFoundException({ chainId, safeTxHash })
    }
    return tx
  }
}
