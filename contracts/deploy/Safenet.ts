import { ethers } from 'hardhat'
import { DeployFunction } from 'hardhat-deploy/types'
import { HardhatRuntimeEnvironment } from 'hardhat/types'

import { ONE_DAY_IN_SECONDS, SEVEN_DAYS_IN_SECONDS } from '../lib/constants'
import tokenConfig from '../lib/deployment/crossChainTokenDetails.json'
import {
  SAFENET_DEPLOYMENT_USER_GUARANTEES_HANDLER_OWNER,
  SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_OWNER,
  SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_DELAY,
  SAFENET_DEPLOYMENT_GUARD_OWNER,
  SAFENET_DEPLOYMENT_GUARD_DELAY,
  SAFENET_DEPLOYMENT_ATTENSTATION_HANDLER_OWNER,
  SAFENET_DEPLOYMENT_ATTENSTATION_HANDLER_DELAY,
  SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_PROOF_PERIOD,
  SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_INIT_PERIOD,
  SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_CHALLENGE_PERIOD,
  SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_EXECUTION_PERIOD,
  SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_COLLATERAL,
  SAFENET_DEPLOYMENT_ENTRY_POINT_RELAYER,
  SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_ALLOWED_TOKEN_NETWORK,
  SAFENET_DEPLOYMENT_COLLATERAL_FEE_BASIS_POINTS,
  SAFENET_DEPLOYMENT_COLLATERAL_FEE_BENEFICIARY
} from '../lib/deployment/parameters'
import {
  getCCIPMessageReceiverAddressFromDeployments,
  getCCIPMessageSenderAddressFromDeployments,
  getContractFromDeploymentArtifacts,
  getHomeChainIdFromHardhatConfig
} from '../lib/deployment/utils'
import { SafenetSettlementEngine } from '../typechain-types'

type TokenNetworkType = {
  chainId: {
    address: string
  }
}

// ATTESTATION HANDLER
async function deployAttestationHandler(
  deploy: HardhatRuntimeEnvironment['deployments']['deploy'],
  deployer: string,
  constructorArguments: {
    protocolGuaranteesAddress: string
    userGuaranteesHandlerAddress: string
    homeChainMessageSenderAddress: string
    homeChainMessageReceiverAddress: string
  }
) {
  let owner = SAFENET_DEPLOYMENT_ATTENSTATION_HANDLER_OWNER
  let delay = SAFENET_DEPLOYMENT_ATTENSTATION_HANDLER_DELAY
  if (!owner) {
    console.warn('SAFENET_DEPLOYMENT_ATTENSTATION_HANDLER_OWNER is not set, using deployer address')
    owner = deployer
  }
  if (!delay) {
    console.warn('SAFENET_DEPLOYMENT_ATTENSTATION_HANDLER_DELAY is not set, using default value (7 days)')
    delay = SEVEN_DAYS_IN_SECONDS.toString()
  }

  await deploy('SafenetAttestationHandler', {
    from: deployer,
    args: [
      owner,
      constructorArguments.protocolGuaranteesAddress,
      constructorArguments.userGuaranteesHandlerAddress,
      constructorArguments.homeChainMessageSenderAddress,
      constructorArguments.homeChainMessageReceiverAddress,
      delay
    ],
    log: true,
    deterministicDeployment: true
  })
}

// PROTOCOL GUARANTEES
async function deployProtocolGuarantees(deploy: HardhatRuntimeEnvironment['deployments']['deploy'], deployer: string) {
  let safenetProtocolGuaranteesOwner = SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_OWNER
  let safenetProtocolGuaranteesDelay = SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_DELAY
  let tokenNetwork = SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_ALLOWED_TOKEN_NETWORK
  if (!safenetProtocolGuaranteesOwner) {
    console.warn('SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_OWNER is not set, using deployer address')
    safenetProtocolGuaranteesOwner = deployer
  }
  if (!safenetProtocolGuaranteesDelay) {
    console.warn('SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_DELAY is not set, using default value')
    safenetProtocolGuaranteesDelay = ONE_DAY_IN_SECONDS.toString()
  }
  if (!tokenNetwork) {
    console.warn('SAFENET_DEPLOYMENT_PROTOCOL_GUARANTEES_ALLOWED_TOKEN_NETWORK is not set, using Testnet values')
    tokenNetwork = 'Testnet'
  }
  const chainIds: bigint[] = []
  const tokenAddresses: string[] = []
  const tokenNetworkConfig: TokenNetworkType = tokenConfig[tokenNetwork]
  for (const [chainId, value] of Object.entries(tokenNetworkConfig)) {
    chainIds.push(BigInt(chainId))
    tokenAddresses.push(value.address)
  }

  return await deploy('SafenetProtocolGuarantees', {
    from: deployer,
    args: [safenetProtocolGuaranteesOwner, safenetProtocolGuaranteesDelay, chainIds, tokenAddresses],
    log: true,
    deterministicDeployment: true
  })
}

// USER GUARANTEES HANDLER
async function deployUserGuaranteesHandler(
  deploy: HardhatRuntimeEnvironment['deployments']['deploy'],
  deployer: string
) {
  let safenetUserGuaranteesHandlerOwner = SAFENET_DEPLOYMENT_USER_GUARANTEES_HANDLER_OWNER
  if (!safenetUserGuaranteesHandlerOwner) {
    console.warn('SAFENET_DEPLOYMENT_USER_GUARANTEES_HANDLER_OWNER is not set, using deployer address')
    safenetUserGuaranteesHandlerOwner = deployer
  }
  return await deploy('SafenetUserGuaranteesHandler', {
    from: deployer,
    args: [safenetUserGuaranteesHandlerOwner],
    log: true,
    deterministicDeployment: true
  })
}

// SAFENET GUARD
async function deploySafenetGuard(deploy: HardhatRuntimeEnvironment['deployments']['deploy'], deployer: string) {
  let owner = SAFENET_DEPLOYMENT_GUARD_OWNER
  if (!owner) {
    console.warn('SAFENET_DEPLOYMENT_GUARD_OWNER is not set, using deployer address')
    owner = deployer
  }

  let delay = SAFENET_DEPLOYMENT_GUARD_DELAY ? BigInt(SAFENET_DEPLOYMENT_GUARD_DELAY) : 0
  if (!delay) {
    console.warn('SAFENET_DEPLOYMENT_GUARD_DELAY is not set, using 1 day')
    delay = ONE_DAY_IN_SECONDS
  }

  await deploy('SafenetGuard', {
    from: deployer,
    args: [owner, delay],
    log: true,
    deterministicDeployment: true
  })
}

// SETTLEMENT ENGINE
async function deploySettlementEngine(
  deploy: HardhatRuntimeEnvironment['deployments']['deploy'],
  deployer: string,
  constructorArguments: {
    homeChainId: bigint
    attestationHandlerAddress: string
    messageReceiverAddress: string
  }
) {
  let proofPeriod = SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_PROOF_PERIOD
  if (!proofPeriod) {
    console.warn('SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_PROOF_PERIOD is not set, using default value')
    proofPeriod = ONE_DAY_IN_SECONDS.toString()
  }
  let initPeriod = SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_INIT_PERIOD
  if (!initPeriod) {
    console.warn('SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_INIT_PERIOD is not set, using default value')
    initPeriod = SEVEN_DAYS_IN_SECONDS.toString()
  }
  let challengePeriod = SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_CHALLENGE_PERIOD
  if (!challengePeriod) {
    console.warn('SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_CHALLENGE_PERIOD is not set, using default value')
    challengePeriod = ONE_DAY_IN_SECONDS.toString()
  }
  let executionPeriod = SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_EXECUTION_PERIOD
  if (!executionPeriod) {
    console.warn('SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_EXECUTION_PERIOD is not set, using default value')
    executionPeriod = SEVEN_DAYS_IN_SECONDS.toString()
  }
  let collateral = SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_COLLATERAL
  if (!collateral) {
    console.warn('SAFENET_DEPLOYMENT_SETTLEMENT_ENGINE_PARAMS_COLLATERAL is not set, using default value')
    collateral = ethers.parseEther('0.1').toString()
  }
  let collateralFeeBasisPoints = SAFENET_DEPLOYMENT_COLLATERAL_FEE_BASIS_POINTS
  if (!collateralFeeBasisPoints) {
    console.warn('SAFENET_DEPLOYMENT_COLLATERAL_FEE_BASIS_POINTS is not set, using default value')
    collateralFeeBasisPoints = '10000'
  }
  let collateralFeeBeneficiary = SAFENET_DEPLOYMENT_COLLATERAL_FEE_BENEFICIARY
  if (!collateralFeeBeneficiary) {
    console.warn('SAFENET_DEPLOYMENT_COLLATERAL_FEE_BENEFICIARY is not set, using deployer address')
    collateralFeeBeneficiary = deployer
  }

  const settlementEngineParams: SafenetSettlementEngine.SettlementEngineParamsStruct = {
    proofPeriod,
    initPeriod,
    challengePeriod,
    executionPeriod,
    collateral
  }

  await deploy('SafenetSettlementEngine', {
    from: deployer,
    args: [
      settlementEngineParams,
      constructorArguments.attestationHandlerAddress,
      constructorArguments.homeChainId,
      constructorArguments.messageReceiverAddress,
      collateralFeeBasisPoints,
      collateralFeeBeneficiary
    ],
    log: true,
    deterministicDeployment: true
  })
}

// ENTRY POINT
async function deployEntryPoint(
  deploy: HardhatRuntimeEnvironment['deployments']['deploy'],
  deployer: string,
  constructorArguments: {
    attestationHandlerAddress: string
    homeChainId: bigint
    messageSenderAddress: string
    homeChainMessageReceiverAddress: string
  }
) {
  let relayer = SAFENET_DEPLOYMENT_ENTRY_POINT_RELAYER
  if (!relayer) {
    console.warn('SAFENET_DEPLOYMENT_ENTRY_POINT_RELAYER is not set, using deployer address')
    relayer = deployer
  }

  await deploy('SafenetEntryPoint', {
    from: deployer,
    args: [
      relayer,
      constructorArguments.attestationHandlerAddress,
      constructorArguments.homeChainId,
      constructorArguments.messageSenderAddress,
      constructorArguments.homeChainMessageReceiverAddress
    ],
    log: true,
    deterministicDeployment: true
  })
}

// This is file where we orchestrate the deployment of the Safenet contracts
// Since there are many dependencies between the contracts and also cross-chain dependencies,
// it is easier to have a single file that orchestrates the deployment of all the contracts
const deploy: DeployFunction = async (hre) => {
  const { deployer } = await hre.getNamedAccounts()
  const { deploy } = hre.deployments
  const chainId = await hre.getChainId()
  const homeChainId = await getHomeChainIdFromHardhatConfig(hre.config.networks)
  const isHomeChain = BigInt(chainId) === homeChainId

  const currentChainMessageReceiverAddress = getCCIPMessageReceiverAddressFromDeployments(BigInt(chainId))
  const currentChainMessageSenderAddress = getCCIPMessageSenderAddressFromDeployments(BigInt(chainId))

  const homeChainMessageReceiverAddress = getCCIPMessageReceiverAddressFromDeployments(homeChainId)
  const homeChainMessageSenderAddress = getCCIPMessageSenderAddressFromDeployments(homeChainId)

  // HANDLE HOME CHAIN DEPLOYMENTS
  if (isHomeChain) {
    console.warn('Home chain id detected, deploying Home chain contracts')

    // SAFENET USER GUARANTEES HANDLER
    const userGuaranteesHandler = await deployUserGuaranteesHandler(deploy, deployer)

    // SAFENET PROTOCOL GUARANTEES
    const protocolGuarantees = await deployProtocolGuarantees(deploy, deployer)

    // SAFENET ATTENSTATION HANDLER
    await deployAttestationHandler(deploy, deployer, {
      protocolGuaranteesAddress: protocolGuarantees.address,
      userGuaranteesHandlerAddress: userGuaranteesHandler.address,
      homeChainMessageReceiverAddress,
      homeChainMessageSenderAddress
    })
  }

  // HANDLE ACTION CHAIN DEPLOYMENTS (HOME CHAIN IS ALSO ACTION CHAIN)
  await deploySafenetGuard(deploy, deployer)

  // For home chain deployments, the attestation handler is deployed by the same script
  // For non-home chain deployments, the attestation handler is provided by the user
  const attestationHandler = getContractFromDeploymentArtifacts('SafenetAttestationHandler', homeChainId)
  if (!attestationHandler || !attestationHandler.address || typeof attestationHandler.address !== 'string') {
    throw new Error('SafenetAttestationHandler not found, cannot deploy Settlement Engine or EntryPoint')
  }
  await deploySettlementEngine(deploy, deployer, {
    homeChainId,
    attestationHandlerAddress: attestationHandler.address,
    messageReceiverAddress: currentChainMessageReceiverAddress
  })

  // ENTRYPOINT
  await deployEntryPoint(deploy, deployer, {
    attestationHandlerAddress: attestationHandler.address,
    homeChainId,
    messageSenderAddress: currentChainMessageSenderAddress,
    homeChainMessageReceiverAddress
  })
}

deploy.tags = ['Safenet']

export default deploy
