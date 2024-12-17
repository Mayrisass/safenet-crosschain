import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { Repository } from 'typeorm'
import { Address } from 'viem'

import { SafenetAccountEntity } from './entity/safenet-account.entity'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import {
  AccountAlreadyExistException,
  AccountNotFoundException,
  SafeAlreadyExistException,
  SafeNotFoundException
} from './persistence.error'

@Injectable()
export class AccountPersistence {
  private logger: Logger = new Logger(AccountPersistence.name)

  constructor(
    @InjectRepository(SafenetSafeEntity)
    private safeRepository: Repository<SafenetSafeEntity>,
    @InjectRepository(SafenetAccountEntity)
    private accountRepository: Repository<SafenetAccountEntity>
  ) {}

  /**
   * Check if an account exists
   * @param handle Account handle
   * @returns Boolean
   */
  async accountExistsByHandle(handle: string): Promise<boolean> {
    return this.accountRepository.existsBy({ handle })
  }

  /**
   * Get an account and its active Safes and Guarantees
   * @param handle Account handle
   * @returns SafenetAccountEntity | undefined
   */
  async getAccountByHandle(handle: string): Promise<SafenetAccountEntity | undefined> {
    const account = await this.accountRepository.findOne({
      where: { handle },
      relations: { safes: true, guarantees: true }
    })
    if (account) {
      return account
    }
  }

  /**
   * Create an account with optional Safes and Guarantees
   * @param handle Account handle
   * @param guarantees Array of guarantees
   * @param safes Array of Safes
   * @returns SafenetAccountEntity
   * @throws AccountAlreadyExistException
   */
  async createAccount(
    handle: string,
    guarantees: string[],
    safes: { chainId: number; address: Address; guard: Address }[]
  ): Promise<SafenetAccountEntity> {
    if (await this.accountExistsByHandle(handle)) {
      throw new AccountAlreadyExistException(handle)
    }
    return this.accountRepository.save({
      handle,
      safes,
      guarantees: guarantees.map((guarantee) => ({
        guarantee
      }))
    })
  }

  /**
   * Add a Safe to an existing account
   * @param handle Account handle
   * @param safe Safe to add
   * @throws AccountNotFoundException
   * @throws SafeAlreadyExistException
   */
  async addSafeToAccount(handle: string, safe: { chainId: number; address: Address; guard: Address }): Promise<void> {
    const account = await this.getAccountByHandle(handle)
    if (!account) {
      throw new AccountNotFoundException(handle)
    }
    if (account.safes.find(({ address, chainId }) => address === safe.address && chainId === safe.chainId)) {
      throw new SafeAlreadyExistException(safe.address)
    }
    await this.safeRepository.save({
      ...safe,
      account: account
    })
  }

  /**
   * Activate a Safenet-enabled Safe
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @throws SafeNotFoundException
   */
  async activateSafe(chainId: number, safeAddress: Address): Promise<void> {
    if (!(await this.safeRepository.exists({ where: { address: safeAddress, chainId: chainId } }))) {
      throw new SafeNotFoundException(safeAddress, chainId)
    }
    await this.safeRepository.update({ address: safeAddress, chainId }, { active: true })
  }

  /**
   * Deactivate a Safenet-enabled Safe
   * @param chainId Chain ID
   * @param safeAddress Address of the Safe
   * @throws SafeNotFoundException
   */
  async deactivateSafe(chainId: number, safeAddress: Address): Promise<void> {
    if (!(await this.safeRepository.exists({ where: { address: safeAddress, chainId: chainId } }))) {
      throw new SafeNotFoundException(safeAddress, chainId)
    }
    await this.safeRepository.update({ address: safeAddress, chainId }, { active: false })
  }

  /**
   * Get all active Safenet-enabled Safes for a given address
   * @param address Address
   * @returns Array of SafenetSafeEntity
   */
  async getSafesByAddress(address: Address): Promise<SafenetSafeEntity[]> {
    const safes = await this.safeRepository.findBy({ active: true, address })
    return safes
  }

  /**
   * Get all active Safenet-enabled Safes
   * @returns Array of SafenetSafeEntity
   */
  async getAllSafes(): Promise<SafenetSafeEntity[]> {
    return this.safeRepository.findBy({ active: true })
  }
}
