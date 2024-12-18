import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, Repository } from 'typeorm'
import { Address } from 'viem'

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
    const tx = await this.repository.findOneBy({ id })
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
   * Get all debits of a chain that are READY for settlement
   * @param chainId The ID of the chain
   * @returns List of debits READY for settlement
   */
  async getAllReadyByChainId(chainId: number): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.find({
      where: { chainId, status: 'READY' },
      relations: { transaction: true }
    })

    return settlements
  }
}
