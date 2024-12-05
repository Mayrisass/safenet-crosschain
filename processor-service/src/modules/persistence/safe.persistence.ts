import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Address } from 'viem'

import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import { SafeAlreadyExistException, SafeNotFoundException } from './persistence.error'

@Injectable()
export class SafePersistence {
  private logger: Logger = new Logger(SafePersistence.name)

  constructor(
    @InjectRepository(SafenetSafeEntity)
    private repository: Repository<SafenetSafeEntity>
  ) {}

  /**
   * Persist a Safenet-enabled Safe into the DB
   * @param safeAddress Address of the Safe
   * @param guard Address of the Guard attached to the Safe
   * @param guarantees Array of guarantees for the Safe
   * @returns SafenetSafeEntity
   * @throws SafeAlreadyExistException
   */
  async store(
    chainId: number,
    safeAddress: Address,
    guard: Address,
    guarantees: string[] = []
  ): Promise<SafenetSafeEntity> {
    if (await this.repository.exists({ where: { safe: safeAddress, chainId } })) {
      throw new SafeAlreadyExistException(safeAddress)
    }

    return this.repository.save({
      chainId,
      safe: safeAddress,
      guard,
      // SafenetSafeGuaranteeEntity
      guarantees: guarantees.map((guarantee) => ({
        guarantee
      }))
    })
  }

  /**
   * Activate a Safenet-enabled Safe
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @throws SafeNotFoundException
   */
  async activate(chainId: number, safeAddress: Address): Promise<void> {
    if (!(await this.repository.exists({ where: { safe: safeAddress, chainId: chainId } }))) {
      throw new SafeNotFoundException(safeAddress)
    }
    await this.repository.update({ safe: safeAddress, chainId }, { active: true })
  }

  /**
   * Deactivate a Safenet-enabled Safe
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @throws SafeNotFoundException
   */
  async deactivate(chainId: number, safeAddress: Address): Promise<void> {
    if (!(await this.repository.exists({ where: { safe: safeAddress, chainId: chainId } }))) {
      throw new SafeNotFoundException(safeAddress)
    }
    await this.repository.update({ safe: safeAddress, chainId }, { active: false })
  }

  /**
   * Read a Safenet-enabled Safe from the DB
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @param options Optional options to filter the query
   * @returns SafenetSafeEntity | undefined
   */
  async getByChainIdAndSafeAddress(
    chainId: number,
    safeAddress: Address,
    options?: { active?: boolean }
  ): Promise<SafenetSafeEntity | undefined> {
    const safe = await this.repository.findOne({
      where: { chainId, safe: safeAddress, ...(options?.active ? { active: options.active } : {}) },
      relations: { guarantees: true }
    })

    if (safe) {
      return safe
    }
  }

  /**
   * Get all active Safenet-enabled Safes for a given address
   * @param address Address
   * @returns Array of SafenetSafeEntity
   */
  async getByAddress(address: Address): Promise<SafenetSafeEntity[]> {
    const safes = await this.repository.findBy({ safe: address, active: true })
    return safes
  }

  /**
   * Get all active Safenet-enabled Safes
   * @returns Array of SafenetSafeEntity
   */
  async getAll(): Promise<SafenetSafeEntity[]> {
    return this.repository.findBy({ active: true })
  }
}
