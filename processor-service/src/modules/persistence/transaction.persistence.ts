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
    const entity = await this.repository.save(this.repository.create(request))
    return entity
  }

  /**
   * Mark a transaction as executed
   * @param id The transaction ID
   * @param attestationHash The attestation hash
   * @param fulfilledAt The date the transaction was fulfilled
   * @returns The number of updated transactions
   * @throws TransactionNotFoundException
   */
  async markAsExecuted(id: string, attestationHash: Hash, fulfilledAt: Date): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'EXECUTED', attestationHash, fulfilledAt })
    return result.affected ?? 0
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
      relations: { safeTx: true, spends: true, debits: true, records: true },
      order: { debits: { index: 'ASC' } }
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
      relations: { safeTx: true, spends: true, debits: true, records: true },
      order: { debits: { index: 'ASC' } }
    })
    if (!tx) {
      throw new TransactionNotFoundException({ chainId, safeTx: { safeTxHash } })
    }
    return tx
  }

  /**
   * Get a transaction by attestation hash
   * @param attestationHash The attestation hash
   * @returns The transaction
   * @throws TransactionNotFoundException
   */
  async getByAttestationHash(attestationHash: Hash): Promise<SafenetTransactionEntity> {
    const tx = await this.repository.findOne({
      where: { attestationHash },
      relations: { safeTx: true, spends: true, debits: true, records: true },
      order: { debits: { index: 'ASC' } }
    })
    if (!tx) {
      throw new TransactionNotFoundException({ attestationHash })
    }
    return tx
  }
}
