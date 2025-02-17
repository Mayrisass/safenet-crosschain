import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { In, LessThan, Repository } from 'typeorm'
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
    const tx = await this.repository.findOne({ where: { id }, relations: { transaction: true, challenge: true } })
    if (!tx) {
      throw new SettlementNotFoundException({ id })
    }
    return tx
  }

  /**
   * Adds the `settlementHash` to a settlement.
   *
   * @param id debitId of the settlement
   * @param settlementHash the (pre-computed) hash of the settlement
   * @returns number of affected rows
   */
  async addSettlementHash(id: string, settlementHash: Hash): Promise<number> {
    const result = await this.repository.update({ id }, { settlementHash })
    return result.affected ?? 0
  }

  /**
   * Get a settlement by its settlement hash
   * @param chainId The chain ID
   * @param settlementHash The hash of the settlement
   * @returns The settlement
   * @throws SettlementNotFoundException
   */
  async getBySettlementHash(chainId: number, settlementHash: Hash): Promise<SafenetTransactionDebitEntity> {
    const debit = await this.repository.findOne({
      where: { settlementHash, chainId },
      relations: { transaction: true, challenge: true }
    })
    if (!debit) {
      throw new SettlementNotFoundException({ chainId, settlementHash })
    }
    return debit
  }

  /**
   * Get a settlement by its execution transaction hash
   * @param settlementExecutionHash The hash of the settlement execution transaction
   * @returns The settlement
   * @throws SettlementNotFoundException
   */
  async getByExecutionTxHash(chainId: number, executionTxHash: Hash): Promise<SafenetTransactionDebitEntity> {
    const debit = await this.repository.findOne({
      where: { executionTxHash, chainId },
      relations: { transaction: true }
    })
    if (!debit) {
      throw new SettlementNotFoundException({ chainId, executionTxHash })
    }
    return debit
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
   * @param params The parameters to persist
   * @param params.initTxHash The transaction hash of the settlement initiation
   * @param params.initAt The time of the settlement initiation
   * @param params.settlementHash The transaction hash of the settlement
   * @returns The number of debits marked as INITIATED
   */
  async markAsInitiated(id: string, { initTxHash, initAt }: { initTxHash: Hash; initAt: Date }): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'INITIATED', initTxHash, initAt })
    return result.affected ?? 0
  }

  /**
   * Mark a debit as CHALLENGED
   * @param id The ID of the debit
   * @returns The number of debits marked as CHALLENGED
   */
  async markAsChallenged(id: string): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'CHALLENGED' })
    return result.affected ?? 0
  }

  /**
   * Mark a debit as PROVEN
   * @param id The ID of the debit
   * @returns The number of debits marked as PROVEN
   */
  async markAsProven(id: string): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'PROVEN' })
    return result.affected ?? 0
  }

  /**
   * Mark a debit as FAILED
   * @param id The ID of the debit
   * @returns The number of debits marked as FAILED
   */
  async markAsFailed(id: string): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'FAILED' })
    return result.affected ?? 0
  }

  /**
   * Mark a debit as EXECUTED
   * @param id The ID of the debit
   * @param params The parameters to persist
   * @param params.executionTxHash The transaction hash of the settlement execution
   * @param params.executedAt The time of the settlement execution
   * @returns The number of debits marked as EXECUTED
   */
  async markAsExecuted(
    id: string,
    { executionTxHash, executedAt }: { executionTxHash: Hash; executedAt: Date }
  ): Promise<number> {
    const result = await this.repository.update({ id }, { status: 'EXECUTED', executionTxHash, executedAt })
    return result.affected ?? 0
  }

  /**
   * Get all debits of a transaction that are PENDING, READY,INITIATED or CHALLENGED
   * @param safe The address of the safe
   * @param token The token
   * @param chainId The chain ID (optional)
   * @returns List of debits in progress
   */
  async getProcessingBySafeAndToken(
    safe: Address,
    token: Token,
    chainId?: number
  ): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.findBy({
      safe,
      token,
      status: In(['PENDING', 'READY', 'INITIATED', 'CHALLENGED', 'PROVEN']),
      ...(chainId ? { chainId } : {})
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

  /**
   * Get all debits that are PROVEN OR INITIATED and have passed the delay
   * @param chainId The chain ID
   * @param delay The delay in seconds
   * @returns List of debits PROVEN OR INITIATED with delay passed for the given chain
   */
  async getAllProvenOrInitiatedWithDelayPassed(
    chainId: number,
    delay: number
  ): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.find({
      where: [
        { status: 'PROVEN', chainId },
        { status: 'INITIATED', chainId, initAt: LessThan(new Date(Date.now() - delay * 1000)) }
      ]
    })
    return settlements
  }
}
