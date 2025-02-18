import { forwardRef, Inject, Injectable, Logger, OnModuleInit } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'
import { encodeMultiSendData, SafeAccountConfig } from '@safe-global/protocol-kit'
import {
  getCompatibilityFallbackHandlerDeployments,
  getMultiSendDeployments,
  getSafeL2SingletonDeployments,
  getSafeToL2SetupDeployments
} from '@safe-global/safe-deployments'
import {
  calculateStorageProof,
  EthereumService,
  SAFE_VERSION,
  SafeService,
  SafeTransactionService,
  QueueManager,
  RelayerService,
  SafenetSetupAbi,
  Safe
} from '@safe-global/safenet-nestjs-shared'
import { OperationType } from '@safe-global/types-kit'
import { Job, Queue } from 'bullmq'
import { Address, decodeFunctionData, encodeFunctionData, Hex, parseAbi } from 'viem'

import { BetaAccessListConfig, SmartContractConfig } from '../../libs/config/config.schema'
import { AllowanceService } from '../allowance/allowance.service'
import { AccountPersistence } from '../persistence/account.persistence'
import { AccountNotFoundException } from '../persistence/persistence.error'
import { GuaranteeAlreadyActiveException, GuaranteeNotFoundException } from '../persistence/persistence.error'
import {
  ContractsNotDeployedExeption,
  SafeNotEligibleForBetaAccessError,
  StorageProofMismatchError
} from './account.error'
import {
  DeploySafenetAccountRequestDTO,
  DeploySafenetAccountResponseDTO,
  ExecDeploySafenetAccountDTO,
  SafenetAccountDTO
} from './dto/safenet-account.dto'

export const DEFAULT_GUARANTEE_DISABLED_AFTER = new Date('2200-01-01')

export const SafeProxyFactoryAbi = parseAbi([
  'function createProxyWithNonce(address _singleton, bytes memory initializer, uint256 saltNonce)'
])

@Injectable()
export class AccountService implements OnModuleInit {
  private readonly logger = new Logger(AccountService.name)

  private readonly chainIds: Array<number>
  private readonly guards: Record<number, SmartContractConfig>
  private readonly settlementEngines: Record<number, SmartContractConfig>
  private readonly safenetSetup: Address
  private readonly homeChainId: number
  private deploymentQueue!: Queue<ExecDeploySafenetAccountDTO, string>

  constructor(
    @Inject(ConfigService)
    readonly configService: ConfigService,
    @Inject(forwardRef(() => AllowanceService))
    private readonly allowanceService: AllowanceService,
    @Inject(EthereumService)
    private readonly ethereumService: EthereumService,
    @Inject(AccountPersistence)
    private readonly accountPersistence: AccountPersistence,
    @Inject(SafeTransactionService)
    private readonly safeTransactionService: SafeTransactionService,
    @Inject(RelayerService)
    private readonly relayService: RelayerService,
    @Inject(SafeService)
    private readonly safeService: SafeService,
    @Inject(QueueManager)
    private readonly queueManager: QueueManager
  ) {
    this.chainIds = configService.getOrThrow<Array<number>>('chains')
    this.guards = configService.getOrThrow<Record<number, SmartContractConfig>>('guards')
    this.settlementEngines = configService.getOrThrow<Record<number, SmartContractConfig>>('settlement_engine')
    this.safenetSetup = configService.getOrThrow<Address>('safenet_setup')
    this.homeChainId = configService.getOrThrow<number>('home_chain')
  }

  async onModuleInit() {
    // Register queue to deploy Safenet-enabled Safes
    this.deploymentQueue = await this.queueManager.registerQueue<ExecDeploySafenetAccountDTO, string>({
      queueName: 'safenet_account_deployment_queue',
      executor: this.deploySafe.bind(this)
    })
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// HANDLERS ////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Register a Safenet-enabled Safe in the processor DB.
   * @param request {safeAddress: Address, chainId: number, blockNumber: bigint}
   */
  async registerSafe({
    safeAddress,
    chainId,
    blockNumber
  }: {
    safeAddress: Address
    chainId: number
    blockNumber: bigint
  }): Promise<void> {
    this.logger.log({ msg: 'Register Safenet account', safeAddress, chainId })

    // Load Safe info
    // Note: we should load the Safe directly on-chain rather than using the SafeTransactionService
    // in case the txs-service's indexing job is behind got a newly deployed Safe
    const safe = await this.safeTransactionService.loadSafe({
      chainId,
      safeAddress
    })

    // Check if Safe is eligible for beta access list
    const eligible = this.isSafeEligibleForBetaAccess(safe.owners)
    if (!eligible) {
      throw new SafeNotEligibleForBetaAccessError(safe.address, safe.owners)
    }

    // Check Safe validity by comparing storage proofs
    await this.checkAccountStorageProof(safe, blockNumber)

    // Load and store existing allowance's spenders
    const allowances = await this.allowanceService.loadPastAllowancesSpenders(safeAddress, chainId)
    await this.allowanceService.saveAllowanceSpender(allowances)

    // Find account
    const account = await this.accountPersistence.getAccountByHandle(safeAddress)

    // Create account if not exist
    if (!account) {
      await this.accountPersistence.createAccount(safeAddress, [
        { chainId, address: safeAddress, guard: this.guards[chainId].address }
      ])
      return
    }

    // Add safe to account if not already added
    const accountSafe = account.safes.find((s) => s.chainId === chainId && s.address === safeAddress)
    if (!accountSafe) {
      await this.accountPersistence.addSafeToAccount(account.handle, {
        chainId,
        address: safeAddress,
        guard: this.guards[chainId].address
      })
      return
    }

    // Activate safe if previously unregistered
    if (!accountSafe.active) {
      await this.accountPersistence.activateSafe(chainId, safeAddress)
      return
    }
  }

  /**
   * Unregister a Safenet-enabled Safe from the processor DB.
   * @param request {safeAddress: Address, chainId: number}
   */
  async unregisterSafe({ safeAddress, chainId }: { safeAddress: Address; chainId: number }): Promise<void> {
    this.logger.log({ msg: 'Unregister Safenet account', safeAddress, chainId })

    // Find account
    const account = await this.accountPersistence.getAccountByHandle(safeAddress)

    if (!account) {
      // skip if the safe was not registered before
      return
    }

    // Deactivate safe
    const safe = account.safes.find((s) => s.chainId === chainId && s.address === safeAddress)
    if (safe && safe.active) {
      await this.accountPersistence.deactivateSafe(chainId, safeAddress)
    }
  }

  /**
   * Handle the GuaranteeInstalled event and record new guarantee installed for an account
   * @param request {handle: Address, guaranteeAddress: Address, blockTime: Date}
   */
  async handleGuaranteeInstalled({
    handle,
    guaranteeAddress,
    activeAfter
  }: {
    handle: Address
    guaranteeAddress: Address
    activeAfter: Date
  }): Promise<void> {
    // Check if account exists
    const account = await this.getAccountByHandle(handle)

    // Check if guarantee is not already active for an anterior date
    const guarantee = account.guarantees.find((g) => g.guarantee === guaranteeAddress)
    if (guarantee && guarantee.activeAfter < activeAfter) {
      throw new GuaranteeAlreadyActiveException(handle, guaranteeAddress)
    }

    // Add or Update guarantee to account with time window
    await this.accountPersistence.saveGuarantee(handle, guaranteeAddress, {
      activeAfter,
      inactiveAfter: DEFAULT_GUARANTEE_DISABLED_AFTER
    })
  }

  /**
   * Handle the GuaranteeUninstalled event and record guarantee uninstalled for an account
   * @param request {handle: Address, guaranteeAddress: Address, blockTime: Date}
   */
  async handleGuaranteeUninstalled({
    handle,
    guaranteeAddress,
    inactiveAfter
  }: {
    handle: Address
    guaranteeAddress: Address
    inactiveAfter: Date
  }): Promise<void> {
    // Check if account exists
    const account = await this.getAccountByHandle(handle)

    // Check if guarantee is already installed
    const guarantee = account.guarantees.find((g) => g.guarantee === guaranteeAddress)
    if (!guarantee) {
      throw new GuaranteeNotFoundException(handle, guaranteeAddress)
    }

    // Inactivate guarantee
    await this.accountPersistence.saveGuarantee(handle, guaranteeAddress, {
      activeAfter: guarantee.activeAfter,
      inactiveAfter
    })
  }

  /**
   * Handle the GuaranteeUnregistered event and record guarantee uninstalled for all accounts
   * @param request {guaranteeAddress: Address, unregisteredFrom: Date}
   */
  async handleGuaranteeUnregistered({
    guaranteeAddress,
    unregisteredFrom
  }: {
    guaranteeAddress: Address
    unregisteredFrom: Date
  }): Promise<void> {
    // inactivate guarantee for all accounts
    await this.accountPersistence.inactivateGuarantee(guaranteeAddress, unregisteredFrom)
  }

  //////////////////////////////////////////////////////////////
  /////////////////////////// UTILS ///////////////////////////
  //////////////////////////////////////////////////////////////

  /**
   * Check if the storage proof is correct according to expected values (guard and modules)
   * @param safe the Safe info
   * @param blockNumber the blockNumber of the ChangedGuard event
   * @throws StorageProofMismatchError
   */
  async checkAccountStorageProof(safe: Safe, blockNumber?: bigint | null): Promise<void> {
    const { chainId, address: safeAddress } = safe

    // Get current storage proof and expected storage proof
    const [currentStorageProof, expectedStorageProof] = await Promise.all([
      this.ethereumService.getStorageProof(chainId, safeAddress, blockNumber),
      calculateStorageProof({
        // Keep all user-defined values
        ...safe,
        // Safenet-enabled Safes are always guarded by the SafeGuard and SettlementModule only
        guard: this.guards[chainId].address,
        modules: [this.settlementEngines[chainId].address],
        fallbackHandler: safe.fallbackHandler // TODO: Any fallback handler is allowed for now
      })
    ])

    if (currentStorageProof !== expectedStorageProof) {
      throw new StorageProofMismatchError(chainId, safeAddress, currentStorageProof, expectedStorageProof)
    }
  }

  /**
   * Check if a Safe is eligible for the beta access list
   * Compare the owners of the Safe with the owners of the beta access list
   * @param owners Owners of the Safe
   * @returns true if the Safe is eligible for the beta access list, false otherwise
   * @throws SafeNotDeployedError if the Safe is not deployed
   */
  isSafeEligibleForBetaAccess(owners: Address[]): boolean {
    const betaAccessList = this.configService.getOrThrow<BetaAccessListConfig>('beta_access_list')

    // If beta access list is not enabled, all safes are eligible
    if (!betaAccessList.enabled) {
      return true
    }

    // Check if one of the owners of the Safe matches the beta access list owners
    return owners.some((owner) => betaAccessList.owners.includes(owner))
  }

  /**
   * Get Account with active Safes and Guarantees
   * @param handle string
   * @returns SafenetAccountDTO
   * @throws AccountNotFoundException
   */
  async getAccountByHandle(handle: string): Promise<SafenetAccountDTO> {
    const account = await this.accountPersistence.getAccountByHandle(handle)
    if (!account) {
      throw new AccountNotFoundException(handle)
    }

    return {
      handle,
      guarantees: account.guarantees.map(({ guarantee, inactiveAfter, activeAfter }) => ({
        guarantee,
        inactiveAfter,
        activeAfter
      })),
      safes: account.safes
        .filter(({ active }) => active)
        .map(({ chainId, address, guard }) => ({ chainId, address, guard }))
    }
  }

  /**
   * Deploys a Safe with Safenet setup on all supported chains.
   *
   * The Safenet setup consists of a MultiSend delegateCall which delegate calls the SafeToL2Setup and SafenetSetup contracts.
   * @param request Safe account configuration (owners and threshold)
   * @param options { dryRun: boolean }
   * @returns Safe address of the deployed Safes
   */
  async addSafeToDeploymentQueue(
    request: DeploySafenetAccountRequestDTO,
    options: { dryRun: boolean } = { dryRun: false }
  ): Promise<
    DeploySafenetAccountResponseDTO & {
      jobs: Job[]
    }
  > {
    const multiSendAddress = getMultiSendDeployments({ version: SAFE_VERSION })?.deployments.canonical?.address
    const multiSendAbi = getMultiSendDeployments({ version: SAFE_VERSION })?.abi
    const safeToL2SetupAddress = getSafeToL2SetupDeployments({ version: SAFE_VERSION })?.deployments.canonical?.address
    const safeToL2SetupAbi = getSafeToL2SetupDeployments({ version: SAFE_VERSION })?.abi
    const l2SingletonAddress = getSafeL2SingletonDeployments({ version: SAFE_VERSION })?.deployments.canonical?.address
    const fallbackHandler = getCompatibilityFallbackHandlerDeployments({ version: SAFE_VERSION })?.deployments.canonical
      ?.address

    if (
      !multiSendAddress ||
      !safeToL2SetupAddress ||
      !safeToL2SetupAbi ||
      !l2SingletonAddress ||
      !multiSendAbi ||
      !fallbackHandler
    ) {
      throw new ContractsNotDeployedExeption()
    }

    const data = encodeMultiSendData([
      {
        to: safeToL2SetupAddress,
        data: encodeFunctionData({
          abi: safeToL2SetupAbi,
          functionName: 'setupToL2',
          args: [l2SingletonAddress]
        }),
        value: '0',
        operation: OperationType.DelegateCall
      },
      {
        to: this.safenetSetup,
        data: encodeFunctionData({
          abi: SafenetSetupAbi,
          functionName: 'optIn',
          args: []
        }),
        value: '0',
        operation: OperationType.DelegateCall
      }
    ])

    const safeAccountConfig: SafeAccountConfig = {
      ...request.account,
      to: multiSendAddress,
      data: encodeFunctionData({
        abi: multiSendAbi,
        functionName: 'multiSend',
        args: [data]
      }),
      fallbackHandler
    }

    const safeAddress = await this.safeService.predictSafeAddress({
      chainId: this.homeChainId,
      safeAccountConfig,
      saltNonce: request.saltNonce
    })

    // Check if the Safe is eligible for the beta access list
    const owners = request.account.owners
    if (!this.isSafeEligibleForBetaAccess(owners)) {
      throw new SafeNotEligibleForBetaAccessError(safeAddress, owners)
    }

    // We need the deploymentTx to extract the used factoryAddress and masterCopy
    const deploymentTx = await this.safeService.createDeploySafeTransaction({
      chainId: this.homeChainId,
      safeAccountConfig,
      saltNonce: request.saltNonce
    })

    const factoryAddress = deploymentTx.to
    const masterCopy = decodeFunctionData({
      abi: SafeProxyFactoryAbi,
      data: deploymentTx.data as Hex
    }).args[0]

    const jobs: Job[] = []
    // Only enqueue jobs if not in dry run mode
    if (!options.dryRun) {
      // Enqueue a job for each chain that deploys the Safe
      for (const chainId of this.chainIds) {
        jobs.push(
          await this.deploymentQueue.add('safenet_account_deployment_execution', {
            chainId,
            safeAccountConfig,
            saltNonce: request.saltNonce
          })
        )
      }
    }

    return {
      safeAddress,
      safeAccountConfig,
      saltNonce: request.saltNonce,
      jobs,
      factoryAddress,
      masterCopy,
      safeVersion: SAFE_VERSION
    }
  }

  /**
   * Deploys the given Safe on the given chain.
   *
   * @param deployArgs chainId, accountConfig and saltNonce of the Safe deployment
   * @returns hash of the deployment transaction
   */
  async deploySafe({ chainId, safeAccountConfig, saltNonce }: ExecDeploySafenetAccountDTO): Promise<string> {
    const deployTx = await this.safeService.createDeploySafeTransaction({
      chainId,
      safeAccountConfig,
      saltNonce
    })

    return this.relayService.relayEthTx({
      chainId,
      to: deployTx.to,
      value: BigInt(deployTx.value),
      data: deployTx.data as `0x${string}`
    })
  }
}
