import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { OmitDBKeysRecursively } from '@safe-global/safenet-nestjs-shared/dist/types/common'
import { Repository } from 'typeorm'
import { Address } from 'viem'

import { SafenetAllowanceEntity } from './entity/safenet-allowance.entity'

@Injectable()
export class AllowancePersistence {
  private logger: Logger = new Logger(AllowancePersistence.name)

  constructor(
    @InjectRepository(SafenetAllowanceEntity)
    private allowanceRepository: Repository<SafenetAllowanceEntity>
  ) {}

  /**
   * Save a list of allowances
   * @param allowances List of allowances
   * @returns List of saved allowances
   */
  async saveAllowances(allowances: OmitDBKeysRecursively<SafenetAllowanceEntity>[]): Promise<SafenetAllowanceEntity[]> {
    const entites = this.allowanceRepository.save(allowances.map((a) => this.allowanceRepository.create(a)))
    return entites
  }

  /**
   * Load all allowances for a given safe and token
   * @param chainId Chain ID
   * @param safe Safe address
   * @param token Token address
   * @returns List of allowances
   */
  async loadAllowances(chainId: number, safe: Address, token: Address): Promise<SafenetAllowanceEntity[]> {
    return this.allowanceRepository.find({ where: { chainId, safe, token } })
  }
}
