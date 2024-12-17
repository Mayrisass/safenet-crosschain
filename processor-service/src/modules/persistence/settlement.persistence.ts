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

  async getById(id: string): Promise<SafenetTransactionDebitEntity> {
    const tx = await this.repository.findOneBy({ id })
    if (!tx) {
      throw new SettlementNotFoundException({ id })
    }
    return tx
  }

  async getProcessingBySafeAndToken(safe: Address, token: Token): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.findBy({
      transaction: { safe },
      token,
      status: In(['PENDING', 'INITIATED', 'CHALLENGED'])
    })
    return settlements
  }

  async getAllPendingByChainId(chainId: number): Promise<SafenetTransactionDebitEntity[]> {
    const settlements = await this.repository.find({
      where: { chainId, status: 'PENDING' },
      relations: { transaction: true }
    })

    return settlements
  }
}
