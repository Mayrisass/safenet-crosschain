import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { OmitDBKeysRecursively } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'
import { Hash } from 'viem'

import { ChallengeStatus, SafenetTransactionChallengeEntity } from './entity/safenet-transaction-challenge.entity'

@Injectable()
export class ChallengePersistence {
  private logger: Logger = new Logger(ChallengePersistence.name)

  constructor(
    @InjectRepository(SafenetTransactionChallengeEntity)
    private readonly challengeRepository: Repository<SafenetTransactionChallengeEntity>
  ) {}

  /**
   * Create a new challenge
   * @param challenge The challenge to create
   * @returns The created challenge
   */
  async create(
    challenge: OmitDBKeysRecursively<SafenetTransactionChallengeEntity>
  ): Promise<SafenetTransactionChallengeEntity> {
    const entity = await this.challengeRepository.save(this.challengeRepository.create(challenge))
    return entity
  }

  /**
   * Update the status of a challenge
   * @param chainId The chain ID of the challenge
   * @param settlementHash The settlement hash of the challenge
   * @param status The new status of the challenge
   * @returns The number of affected rows
   */
  async updateStatus(chainId: number, settlementHash: Hash, status: ChallengeStatus): Promise<number> {
    const result = await this.challengeRepository.update({ chainId, settlementHash }, { status })
    return result.affected ?? 0
  }

  /**
   * Get a challenge by its settlement hash
   * @param chainId The chain ID of the challenge
   * @param settlementHash The settlement hash of the challenge
   * @returns The challenge
   */
  async getBySettlementHash(chainId: number, settlementHash: Hash): Promise<SafenetTransactionChallengeEntity | null> {
    const challenge = await this.challengeRepository.findOne({
      where: { settlementHash, chainId }
    })
    return challenge
  }

  /**
   * Get all challenges by their attestation hash
   * @param attestationHash The attestation hash of the transaction
   * @returns The challenges
   */
  async getByAttestationHash(attestationHash: Hash): Promise<SafenetTransactionChallengeEntity[]> {
    const challenges = await this.challengeRepository.find({
      where: { debit: { transaction: { attestationHash } } }
    })
    return challenges
  }
}
