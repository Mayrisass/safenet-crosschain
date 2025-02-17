import { Injectable, Logger } from '@nestjs/common'
import { InjectRepository } from '@nestjs/typeorm'
import { MoreThan, Repository } from 'typeorm'
import { Address } from 'viem'

import { SafenetAccountEntity } from './entity/safenet-account.entity'
import { SafenetAccountGuaranteeEntity } from './entity/safenet-guarantee.entity'
import { SafenetSafeEntity } from './entity/safenet-safe.entity'
import {
  AccountAlreadyExistException,
  AccountNotFoundException,
  InvalidTimeWindowException,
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
    private accountRepository: Repository<SafenetAccountEntity>,
    @InjectRepository(SafenetAccountGuaranteeEntity)
    private guaranteeRepository: Repository<SafenetAccountGuaranteeEntity>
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
   * @param safes Array of Safes
   * @returns SafenetAccountEntity
   * @throws AccountAlreadyExistException
   */
  async createAccount(
    handle: string,
    safes: { chainId: number; address: Address; guard: Address }[]
  ): Promise<SafenetAccountEntity> {
    if (await this.accountExistsByHandle(handle)) {
      throw new AccountAlreadyExistException(handle)
    }
    return this.accountRepository.save({ handle, safes })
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
    if (account.safes.some(({ address, chainId }) => address === safe.address && chainId === safe.chainId)) {
      throw new SafeAlreadyExistException(safe.address)
    }
    await this.safeRepository.save({ ...safe, account })
  }

  /**
   * Save a Guarantee for an existing account
   * @param handle Account handle
   * @param guaranteeAddr Guarantee address to safe
   * @param { inactiveAfter, activeAfter }: Time window (epoch) for the guarantee to be active
   * @throws AccountNotFoundException
   */
  async saveGuarantee(
    handle: string,
    guaranteeAddr: Address,
    { activeAfter, inactiveAfter }: { activeAfter: Date; inactiveAfter: Date }
  ): Promise<void> {
    if (activeAfter > inactiveAfter) {
      throw new InvalidTimeWindowException(activeAfter, inactiveAfter)
    }
    const account = await this.getAccountByHandle(handle)
    if (!account) {
      throw new AccountNotFoundException(handle)
    }
    if (account.guarantees.some(({ guarantee }) => guarantee === guaranteeAddr)) {
      await this.guaranteeRepository.update({ guarantee: guaranteeAddr, account }, { inactiveAfter, activeAfter })
    } else {
      await this.guaranteeRepository.insert({ guarantee: guaranteeAddr, account, inactiveAfter, activeAfter })
    }
  }

  /**
   * Inactivate a Guarantee on all accounts if not already inactivated at a previous time
   * @param guarantee Guarantee address
   * @param inactiveAfter time after which the guarantee is inactivated
   * @returns Number of accounts affected
   */
  async inactivateGuarantee(guarantee: Address, inactiveAfter: Date): Promise<number> {
    const result = await this.guaranteeRepository.update(
      { guarantee, inactiveAfter: MoreThan(inactiveAfter) },
      { inactiveAfter }
    )
    return result.affected ?? 0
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
