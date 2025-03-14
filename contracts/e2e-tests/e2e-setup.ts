/* eslint-disable no-console */
import { AddressLike, ethers, Mnemonic } from 'ethers'

import {
  deployCCIPMessageReceiver,
  deployGuard,
  deployProtocolGuarantees,
  deployUserGuaranteesHandler,
  deployAttestationHandler,
  deploySettlementEngine,
  deployMintableERC20,
  deployEntryPoint
} from '../test/deploy'
import { configureAndDeployMultiple } from '../test/deploy/CCIPMessageSender'
import { createSafe } from '../test/utils/safe'
import { sameHexString } from '../test/utils/strings'
import { SafenetSettlementEngine } from '../typechain-types'
import {
  getRunnerMnemonic,
  logAddresses,
  logAddress,
  logAttestationHandlerConfiguration,
  ONE_MINUTE_IN_SECONDS,
  getSafeProxyFactory,
  getSafeSingleton,
  RUNNER_MNEMONIC_DERIVATION_PATH
} from './utils'

type TestSceneOptions = {
  homeChainRpcUrl: string
  spendChainRpcUrl: string
  debitChainRpcUrl: string
  settlementEngineParams: SafenetSettlementEngine.SettlementEngineParamsStruct
  skipTokenRefills?: boolean
  erc20TransferAmount: bigint
}

/**
 * Creates a deterministic test scene with contracts deployed across multiple chains for end-to-end testing.
 *
 * This function sets up a complete Safenet protocol environment across three chains (home, spend, and debit),
 * deploying and configuring all necessary contracts including:
 * - ERC20 tokens on each chain
 * - CCIP messaging infrastructure (senders and receivers)
 * - Protocol guarantees and user guarantees handlers
 * - Attestation handler on the home chain
 * - Entry points on all chains
 * - Safenet guards
 * - Settlement engines
 * - Safe smart contract wallets
 *
 * The function also handles initialization of contracts and setting up token balances and allowances
 * for testing transactions.
 *
 * The contract arrays MUST follow the following order:
 * [home chain, spend chain, debit chain]
 *
 * The function relies on deterministic deployment mechanism and MUST return the same contracts
 * for the same input parameters.
 *
 * @param {TestSceneOptions} options - Configuration options for the test scene
 * @param {string} options.homeChainRpcUrl - RPC URL for the home chain
 * @param {string} options.spendChainRpcUrl - RPC URL for the spend chain
 * @param {string} options.debitChainRpcUrl - RPC URL for the debit chain
 * @param {SafenetSettlementEngine.SettlementEngineParamsStruct} options.settlementEngineParams - Parameters for the settlement engine
 * @param {boolean} [options.skipTokenRefills] - Whether to skip minting tokens and setting allowances
 * @param {bigint} options.erc20TransferAmount - Amount of ERC20 tokens to mint and approve
 *
 * @returns {Promise<{
 *   safes: ethers.Contract[],
 *   homeChainSigner: ethers.Signer,
 *   spendChainSigner: ethers.Signer,
 *   debitChainSigner: ethers.Signer,
 *   settlementEngines: Array<{settlementEngine: ethers.Contract}>,
 *   mintableErc20s: Array<{token: ethers.Contract}>,
 *   signers: readonly [ethers.Signer, ethers.Signer, ethers.Signer],
 *   entryPoints: Array<{entryPoint: ethers.Contract}>,
 *   homeChainId: bigint,
 *   spendChainId: bigint,
 *   debitChainId: bigint,
 *   providers: readonly [ethers.Provider, ethers.Provider, ethers.Provider],
 *   safenetAttestationHandler: {attestationHandler: ethers.Contract},
 *   messageSenders: Array<{ccipMessageSender: ethers.Contract, options: any}>,
 *   messageReceivers: Array<{ccipMessageReceiver: ethers.Contract}>,
 *   protocolGuarantees: {protocolGuarantees: ethers.Contract}
 * }>} The complete test environment with all deployed contracts and configurations
 */
async function getDeterministicTestScene(options: TestSceneOptions) {
  const wallet = ethers.HDNodeWallet.fromMnemonic(
    Mnemonic.fromPhrase(getRunnerMnemonic()),
    RUNNER_MNEMONIC_DERIVATION_PATH
  )

  const homeChainProvider = new ethers.JsonRpcProvider(options.homeChainRpcUrl)
  const spendChainProvider = new ethers.JsonRpcProvider(options.spendChainRpcUrl)
  const debitChainProvider = new ethers.JsonRpcProvider(options.debitChainRpcUrl)
  const providers = [homeChainProvider, spendChainProvider, debitChainProvider] as const

  const homeChainSigner = wallet.connect(homeChainProvider)
  const spendChainSigner = wallet.connect(spendChainProvider)
  const debitChainSigner = wallet.connect(debitChainProvider)
  const signers = [homeChainSigner, spendChainSigner, debitChainSigner] as const

  console.log(`Using wallet ${wallet.address} as a test runner\n`)

  const { chainId: homeChainId } = await homeChainProvider.getNetwork()
  const { chainId: spendChainId } = await spendChainProvider.getNetwork()
  const { chainId: debitChainId } = await debitChainProvider.getNetwork()
  const chainIds = [homeChainId, spendChainId, debitChainId] as const

  const mintableErc20s = await Promise.all(
    signers.map(async (signer) =>
      deployMintableERC20({
        symbol: 'SFNT',
        decimals: 18,
        runner: signer
      })
    )
  )
  await logAddresses(
    'Mintable ERC20s',
    mintableErc20s.map(({ token }) => token)
  )

  // CCIP MESSAGING DEPLOYMENTS
  // For simplicity we reuse the same configuration for all chains
  const messageSenders = await configureAndDeployMultiple(signers)
  await logAddresses(
    'Message Senders',
    messageSenders.map(({ ccipMessageSender }) => ccipMessageSender)
  )
  const messageSenderAddresses = await Promise.all(
    messageSenders.map(({ ccipMessageSender }) => ccipMessageSender.getAddress())
  )
  const messageReceivers = await Promise.all(
    messageSenders.map(({ options }, i) => {
      return deployCCIPMessageReceiver({
        router: options.router,
        messageSenders: messageSenderAddresses,
        chainIds: options.chainIds,
        chainSelectors: options.chainSelectors,
        runner: signers[i]
      })
    })
  )
  await logAddresses(
    'Message Receivers',
    messageReceivers.map(({ ccipMessageReceiver }) => ccipMessageReceiver)
  )

  // HOME CHAIN
  const userGuaranteesHandler = await deployUserGuaranteesHandler({ owner: wallet.address, runner: homeChainSigner })
  await logAddress(userGuaranteesHandler.userGuaranteesHandler, 'User Guarantees Handler')
  const protocolGuarantees = await deployProtocolGuarantees({
    owner: wallet.address,
    chainIds: [...chainIds],
    tokenAddresses: await Promise.all(mintableErc20s.map(async ({ token }) => token.getAddress())),
    runner: homeChainSigner
  })
  await logAddress(protocolGuarantees.protocolGuarantees, 'Protocol Guarantees')
  const safenetAttestationHandler = await deployAttestationHandler({
    owner: wallet.address,
    protocolGuarantees: await protocolGuarantees.protocolGuarantees.getAddress(),
    userGuaranteesHandler: await userGuaranteesHandler.userGuaranteesHandler.getAddress(),
    messageSender: await messageSenders[0].ccipMessageSender.getAddress(),
    messageReceiver: await messageReceivers[0].ccipMessageReceiver.getAddress(),
    delay: ONE_MINUTE_IN_SECONDS * 3n,
    runner: homeChainSigner
  })
  await logAddress(safenetAttestationHandler.attestationHandler, 'Attestation Handler')

  // ACTION CHAINS
  const entryPoints = await Promise.all(
    signers.map(async (signer, i) =>
      deployEntryPoint({
        runner: signer,
        homeChainId,
        relayer: await signer.getAddress(),
        attestationHandler: await safenetAttestationHandler.attestationHandler.getAddress(),
        messageSender: await messageSenders[i].ccipMessageSender.getAddress(),
        // It only sends messages to the home chain
        messageReceiver: await messageReceivers[0].ccipMessageReceiver.getAddress()
      })
    )
  )
  await logAddresses(
    '\nEntry Points',
    entryPoints.map(({ entryPoint }) => entryPoint)
  )

  const safenetGuards = await Promise.all(
    signers.map(async (signer) =>
      deployGuard({
        owner: homeChainSigner.address,
        delay: ONE_MINUTE_IN_SECONDS,
        runner: signer
      })
    )
  )
  await logAddresses(
    'Guards',
    safenetGuards.map(({ guard }) => guard)
  )

  // Setting entrypoint address in guards if needed
  await Promise.all(
    signers.map(async (_, i) => {
      const entryPointAddressInGuard = await safenetGuards[i].guard.entryPoint()
      const entryPointAddress = await entryPoints[i].entryPoint.getAddress()

      if (!sameHexString(entryPointAddressInGuard, entryPointAddress)) {
        return safenetGuards[i].guard.setEntryPoint(entryPointAddress).then((tx) => tx.wait())
      }
    })
  )
  console.log('Entrypoint address set in guards\n')

  const settlementEngines = await Promise.all(
    signers.map(async (signer, i) =>
      deploySettlementEngine({
        runner: signer,
        settlementEngineParams: options.settlementEngineParams,
        attestationHandler: await safenetAttestationHandler.attestationHandler.getAddress(),
        homeChainId,
        messageReceiver: await messageReceivers[i].ccipMessageReceiver.getAddress()
      })
    )
  )
  await logAddresses(
    'Settlement Engines',
    settlementEngines.map(({ settlementEngine }) => settlementEngine)
  )

  // Initialize the attestation handler if needed. The initialization is a separate only callable once step,
  // so we have to check if it's already initialized
  const homeChainEntryPoint = await safenetAttestationHandler.attestationHandler.entryPoints(homeChainId)
  if (sameHexString(homeChainEntryPoint, ethers.ZeroAddress)) {
    console.log('Initializing the attestation handler\n')

    await safenetAttestationHandler.attestationHandler
      .initializer(
        chainIds as unknown as bigint[],
        (await Promise.all(entryPoints.map(({ entryPoint }) => entryPoint.getAddress()))) as AddressLike[],
        await Promise.all(
          settlementEngines.map(async ({ settlementEngine }) => ({
            messageReceiver: await settlementEngine.MESSAGE_RECEIVER(),
            settlementContract: await settlementEngine.getAddress()
          }))
        )
      )
      .then((tx) => tx.wait())
  }
  await logAttestationHandlerConfiguration(safenetAttestationHandler.attestationHandler, chainIds)
  console.log('Entrypoint address & Settlement channel set in the attestation handler\n')

  // SAFE CONTRACTS DEPLOYMENTS
  // Version 1.4.1 has the same address for all chains, so we can retrieve it only once
  const safeProxyFactory = getSafeProxyFactory(homeChainId, homeChainProvider)
  const safeSingleton = getSafeSingleton(homeChainId, homeChainProvider)

  const safes = await Promise.all(
    signers.map(async (signer, i) => {
      const proxyFactory = safeProxyFactory.connect(signer)
      const singleton = safeSingleton.connect(signer)

      return createSafe({
        owner: signer,
        safeProxyFactory: proxyFactory,
        singleton,
        // Hardcoded TokenCallbackHandler address because it's not a part of safe-deployments
        fallbackHandler: '0xeDCF620325E82e3B9836eaaeFdc4283E99Dd7562',
        guard: await safenetGuards[i].guard.getAddress(),
        safeModule: await settlementEngines[i].settlementEngine.getAddress(),
        saltNonce: 0n
      })
    })
  )
  await logAddresses('Safes', safes)

  // Prefund the safe and the LP with the tokens
  // Set an allowance for the entry point to spend the tokens
  if (!options.skipTokenRefills) {
    console.log('Minting tokens and setting allowance')
    const liquidityProvider = spendChainSigner
    const spendChainEntryPoint = entryPoints[1].entryPoint
    const spendChainToken = mintableErc20s[1].token
    const debitChainToken = mintableErc20s[2].token
    const debitChainSafeBalance = await debitChainToken.balanceOf(await safes[0].getAddress())
    console.log('Debit chain safe balance', debitChainSafeBalance)
    if (debitChainSafeBalance < options.erc20TransferAmount) {
      await debitChainToken.mint(await safes[0].getAddress(), options.erc20TransferAmount).then((tx) => tx.wait())
    }
    const spendChainSafeBalance = await spendChainToken.balanceOf(liquidityProvider.address)
    console.log('Spend chain safe balance', spendChainSafeBalance)
    if (spendChainSafeBalance < options.erc20TransferAmount) {
      await spendChainToken.mint(liquidityProvider.address, options.erc20TransferAmount).then((tx) => tx.wait())
    }
    const spendChainSafeAllowance = await spendChainToken.allowance(
      liquidityProvider.address,
      await spendChainEntryPoint.getAddress()
    )
    if (spendChainSafeAllowance < options.erc20TransferAmount) {
      await spendChainToken
        .approve(await spendChainEntryPoint.getAddress(), options.erc20TransferAmount)
        .then((tx) => tx.wait())
    }
  }
  console.log('Minted tokens and allowance set')

  return {
    safes,
    homeChainSigner,
    spendChainSigner,
    debitChainSigner,
    settlementEngines,
    mintableErc20s,
    signers,
    entryPoints,
    homeChainId,
    spendChainId,
    debitChainId,
    providers,
    safenetAttestationHandler,
    messageSenders,
    messageReceivers,
    protocolGuarantees
  }
}

export { getDeterministicTestScene }
