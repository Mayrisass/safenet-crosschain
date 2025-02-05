import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { OmitDBKeysRecursively } from '@safe-global/safenet-nestjs-shared/dist/types/common'
import { Repository } from 'typeorm'
import { Hash } from 'viem'

import { DebitNotFoundException } from '../settlement/settlement.error'
import { SafenetTransactionChallengeEntity } from './entity/safenet-transaction-challenge.entity'
import { DebitStatus, SafenetTransactionDebitEntity } from './entity/safenet-transaction-debit.entity'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'

export type NewAttestation = OmitDBKeysRecursively<SafenetTransactionEntity, 'transaction'>
export type NewChallenge = OmitDBKeysRecursively<SafenetTransactionChallengeEntity>
@Injectable()
export class PersistenceService {
  private logger: Logger = new Logger(PersistenceService.name)

  constructor(
    @InjectRepository(SafenetTransactionEntity)
    private transactionRepository: Repository<SafenetTransactionEntity>,
    @InjectRepository(SafenetTransactionDebitEntity)
    private debitRepository: Repository<SafenetTransactionDebitEntity>,
    @InjectRepository(SafenetTransactionChallengeEntity)
    private challengeRepository: Repository<SafenetTransactionChallengeEntity>
  ) {}

  /**
   * Store an attestation
   * @param request The attestation to store (include transaction, spends, debits and records)
   * @returns The stored attestation
   */
  async storeAttestation(request: NewAttestation): Promise<SafenetTransactionEntity> {
    const entity = await this.transactionRepository.save(request)
    return entity
  }

  /**
   * Store a new challenge
   * @param request The challenge to store
   * @returns The stored challenge
   */
  async storeChallenge(request: NewChallenge): Promise<SafenetTransactionChallengeEntity> {
    const entity = await this.challengeRepository.save(request)
    return entity
  }

  /**
   * Update the status of a debit (with transaction hash and date when the action was performed)
   * @param settlementHash The settlement hash
   * @param status The new status
   * @param txHash The transaction hash
   * @param at The date of the transaction
   * @returns The number of rows affected
   */
  async updateDebitStatus(
    settlementHash: Hash,
    chainId: number,
    status: DebitStatus,
    { txHash, at }: { txHash: Hash; at: Date }
  ): Promise<number> {
    const debit = await this.getDebitBySettlementHash(settlementHash, chainId)
    if (!debit) {
      throw new DebitNotFoundException(settlementHash, chainId)
    }
    const result = await this.debitRepository.update(debit.id, {
      status,
      ...(status === DebitStatus.INITIATED && { initTxHash: txHash, initAt: at }),
      ...(status === DebitStatus.CHALLENGED && { challengedTxHash: txHash, challengedAt: at })
    })
    return result.affected ?? 0
  }

  /**
   * Get a transaction by ID and populate its spends, debits, and records
   * @param id The transaction ID
   * @returns The transaction with its spends, debits, and records or null if not found
   */
  async getById(id: string): Promise<SafenetTransactionEntity | null> {
    const tx = await this.transactionRepository.findOne({
      where: { id },
      relations: { spends: true, debits: true, records: true }
    })
    return tx
  }

  /**
   * Get a transaction by attestation hash and populate its spends, debits, and records
   * @param attestationHash The attestation hash
   * @returns The transaction with its spends, debits, and records or null if not found
   */
  async getByAttestationHash(attestationHash: Hash): Promise<SafenetTransactionEntity | null> {
    const tx = await this.transactionRepository.findOne({
      where: { attestationHash },
      relations: { spends: true, debits: true, records: true }
    })
    return tx
  }

  /**
   * Get a debit by settlement hash and populate its transaction
   * @param settlementHash The settlement hash
   * @param chainId The chain id
   * @returns The debit with its transaction or null if not found
   */
  async getDebitBySettlementHash(settlementHash: Hash, chainId: number): Promise<SafenetTransactionDebitEntity | null> {
    const debit = await this.debitRepository.findOne({
      where: { settlementHash, chainId },
      relations: { transaction: true }
    })
    return debit
  }

  /**
   * Get a challenge by settlement hash and chain id
   * @param settlementHash The settlement hash
   * @param chainId The chain id
   * @returns The challenge or null if not found
   */
  async getChallengeBySettlementHash(
    settlementHash: Hash,
    chainId: number
  ): Promise<SafenetTransactionChallengeEntity | null> {
    const challenge = await this.challengeRepository.findOne({ where: { settlementHash, chainId } })
    return challenge
  }
}
