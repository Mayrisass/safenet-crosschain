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

  /**
   * Store a transaction
   * @param request The transaction to store
   * @returns The stored transaction
   */
  async store(request: ExecTransactionDTO): Promise<SafenetTransactionEntity> {
    const entity = await this.repository.save(request)
    return entity
  }

  /**
   * Mark a transaction as executed
   * @param id The transaction ID
   * @returns The updated transaction
   * @throws TransactionNotFoundException
   */
  async markAsExecuted(id: string): Promise<SafenetTransactionEntity> {
    const tx = await this.getById(id)
    return this.repository.save({ ...tx, status: 'EXECUTED' })
  }

  /**
   * Get a transaction by ID
   * @param id The transaction ID
   * @returns The transaction
   * @throws TransactionNotFoundException
   */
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

  /**
   * Get a transaction by SafeTxHash
   * @param chainId The chain ID
   * @param safeTxHash The SafeTxHash
   * @returns The transaction
   * @throws TransactionNotFoundException
   */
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
