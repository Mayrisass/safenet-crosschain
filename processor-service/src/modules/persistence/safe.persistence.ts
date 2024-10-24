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
   * @returns SafenetSafeEntity
   * @throws SafeAlreadyExistException
   */
  async store(
    chainId: number,
    safeAddress: Address,
    guard: Address,
    guarantees: string[] = []
  ): Promise<SafenetSafeEntity> {
    if (await this.repository.exists({ where: { safe: safeAddress } })) {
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
   * Read a Safenet-enabled Safe from the DB
   * @param safeAddress Address of the Safe
   * @returns SafenetSafeEntity
   * @throws SafeNotFoundException
   */
  async getByChainIdAndSafeAddress(chainId: number, safeAddress: Address): Promise<SafenetSafeEntity> {
    const safe = await this.repository.findOne({
      where: { chainId, safe: safeAddress },
      relations: { guarantees: true }
    })

    if (!safe) {
      throw new SafeNotFoundException(safeAddress)
    }
    return safe
  }

  /**
   * Get all Safenet-enabled Safes for a given chain
   * @param chainId Chain ID
   * @returns Array of SafenetSafeEntity
   */
  async getByChainId(chainId: number): Promise<SafenetSafeEntity[]> {
    const safes = await this.repository.findBy({ chainId })
    return safes
  }

  /**
   * Get all Safenet-enabled Safes for a given address
   * @param address Address
   * @returns Array of SafenetSafeEntity
   */
  async getByAddress(address: Address): Promise<SafenetSafeEntity[]> {
    const safes = await this.repository.findBy({ safe: address })
    return safes
  }

  /**
   * Get all unique Safenet-enabled Safes
   * @returns Array of Address
   */
  async getUniqueAddresses(): Promise<Address[]> {
    const uniqueAddresses = await this.repository
      .createQueryBuilder('s')
      .select('s.safe')
      .distinctOn(['s.safe'])
      .getMany()
    return uniqueAddresses.map(({ safe }) => safe)
  }
}
