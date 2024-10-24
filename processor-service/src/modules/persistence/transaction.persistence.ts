import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { ExecTransactionDTO } from '../safenet/dto/exectransaction.dto'
import { Address, Hash } from 'viem'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TransactionNotFoundException } from './persistence.error'
import { Token } from '../../libs/types'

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
      status: 'PROCESSING'
    })
    return entity
  }

  async markAsSettled(id: string, settlementHash: Hash): Promise<SafenetTransactionEntity> {
    if (!(await this.repository.existsBy({ id }))) {
      throw new TransactionNotFoundException({ id })
    }

    await this.repository.update(id, { settlementHash, status: 'SETTLED' })

    const txUpdated = await this.repository.findOneBy({ id })
    return txUpdated as SafenetTransactionEntity
  }

  async getById(id: string): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOneBy({ id })
    if (!tx) {
      throw new TransactionNotFoundException({ id })
    }
    return tx
  }

  async getBySafeTxHash(chainId: number, safeTxHash: Hash): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOneBy({ destChainId: chainId, safeTxHash })
    if (!tx) {
      throw new TransactionNotFoundException({ destChainId: chainId, safeTxHash })
    }
    return tx
  }

  async getProcessingBySafeAndToken(safe: Address, token: Token): Promise<SafenetTransactionEntity[]> {
    const txs = await this.repository.findBy({ safe, fundsReqToken: token, status: 'PROCESSING' })
    return txs
  }

  async getAllProcessingBySrcChainId(srcChainId: number): Promise<SafenetTransactionEntity[]> {
    const txs = await this.repository.findBy({ status: 'PROCESSING', srcChainId })
    return txs
  }
}
