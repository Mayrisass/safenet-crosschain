import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { OmitDBKeysRecursively } from '@safe-global/safenet-nestjs-shared'
import { Repository } from 'typeorm'
import { Hash } from 'viem'

import { SafenetTransactionChallengeEntity } from './entity/safenet-transaction-challenge.entity'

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

  async getBySettlementHash(chainId: number, settlementHash: Hash): Promise<SafenetTransactionChallengeEntity | null> {
    const challenge = await this.challengeRepository.findOne({
      where: { settlementHash, chainId }
    })
    return challenge
  }
}
