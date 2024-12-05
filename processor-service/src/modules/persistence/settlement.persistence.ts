import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Address, Hash } from 'viem'

import { Token } from '../../libs/types'
import { SafenetTransactionFundsSettlementEntity } from './entity/safenet-transaction.entity'
import { SettlementNotFoundException } from './persistence.error'

@Injectable()
export class SettlementPersistence {
  private logger: Logger = new Logger(SettlementPersistence.name)

  constructor(
    @InjectRepository(SafenetTransactionFundsSettlementEntity)
    private repository: Repository<SafenetTransactionFundsSettlementEntity>
  ) {}

  async markAsSettled(id: string, settlementHash: Hash): Promise<SafenetTransactionFundsSettlementEntity> {
    if (!(await this.repository.existsBy({ id }))) {
      throw new SettlementNotFoundException({ id })
    }

    await this.repository.update(id, { settlementHash, status: 'SETTLED' })

    const txUpdated = await this.repository.findOneBy({ id })
    return txUpdated as SafenetTransactionFundsSettlementEntity
  }

  async getById(id: string): Promise<SafenetTransactionFundsSettlementEntity> {
    const tx = await this.repository.findOneBy({ id })
    if (!tx) {
      throw new SettlementNotFoundException({ id })
    }
    return tx
  }

  async getProcessingBySafeAndToken(safe: Address, token: Token): Promise<SafenetTransactionFundsSettlementEntity[]> {
    const settlements = await this.repository.findBy({ transaction: { safe }, token, status: 'PROCESSING' })
    return settlements
  }

  async getAllProcessingByChainId(chainId: number): Promise<SafenetTransactionFundsSettlementEntity[]> {
    const settlements = await this.repository.find({
      where: { chainId, status: 'PROCESSING' },
      relations: { transaction: true }
    })

    return settlements
  }
}
