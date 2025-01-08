import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { Address, Hash } from 'viem'

import { Token } from '../../libs/types'
import { SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SettlementNotFoundException } from './persistence.error'

@Injectable()
export class SettlementPersistence {
  private logger: Logger = new Logger(SettlementPersistence.name)

  constructor(
    @InjectRepository(SafenetTransactionDebitEntity)
    private repository: Repository<SafenetTransactionDebitEntity>
  ) {}

  /**
   * Get a settlement by its ID
   * @param id The ID of the settlement
   * @returns The settlement
   * @throws SettlementNotFoundException
   */
  async getById(id: string): Promise<SafenetTransactionDebitEntity> {
    const tx = await this.repository.findOne({ where: { id }, relations: { transaction: true } })
    if (!tx) {
      throw new SettlementNotFoundException({ id })
    }
    return tx
  }

  /**
   * Mark all debits of a transaction as READY for settlement
   * @param txId The ID of the transaction
   * @returns The number of debits marked as READY
   */
  async markAsReady(txId: string): Promise<number> {
    const result = await this.repository.update({ transaction: { id: txId }, status: 'PENDING' }, { status: 'READY' })
    return result.affected ?? 0
  }

  /**
   * Mark a debit as INITIATED
   * @param id The ID of the debit
   * @param initTxHash The transaction hash of the settlement initiation
   * @param initAt The time of the settlement initiation
   * @returns The number of debits marked as INITIATED
   */
  async markAsInitiated(id: string, initTxHash: Hash, initAt: Date): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'INITIATED', initTxHash, initAt })
    return result.affected ?? 0
  }

  /**
   * Get all debits of a transaction that are PENDING, READY,INITIATED or CHALLENGED
   * @param safe The address of the safe
   * @param token The token
   * @returns List of debits in progress
   */
  async getProcessingBySafeAndToken(safe: Address, token: Token): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.findBy({
      transaction: { safe },
      token,
      status: In(['PENDING', 'READY', 'INITIATED', 'CHALLENGED'])
    })
    return settlements
  }

  /**
   * Get all debits that are READY for settlement
   * @returns List of debits READY for settlement
   */
  async getAllReady(): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.find({
      where: { status: 'READY' }
    })

    return settlements
  }
}
