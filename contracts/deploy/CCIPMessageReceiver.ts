import { DeployFunction } from 'hardhat-deploy/types'
import { HardhatRuntimeEnvironment } from 'hardhat/types'

import { getCCIPChainConfigFromChainId, getCCIPSelectorConfig } from '../lib/deployment/ccip'
import {
  fetchChainIdFromNetwork,
  getActionNetworksFromHardhatConfig,
  getCCIPMessageSenderAddressFromDeployments,
  getHomeChainIdFromHardhatConfig
} from '../lib/deployment/utils'

type Arguments = {
  messageSenders: string[]
  chainIds: bigint[]
  chainSelectors: string[]
}

/**
 * Get the arguments for the action chain receiver.
 * It only needs to receive messages from the home chain,
 * so the action chain receiver should contain only the selector for the home chain
 * @param homeChainId The chainId of the home chain
 * @returns The arguments for the action chain receiver
 */
function getActionChainArguments(homeChainId: bigint): Arguments {
  const homeChainSelectorConfig = getCCIPSelectorConfig(homeChainId.toString())
  if (!homeChainSelectorConfig) {
    throw new Error(`No selector config found for chainId: ${homeChainId}`)
  }
  const homeChainMessageSenderAddress = getCCIPMessageSenderAddressFromDeployments(homeChainId)

  return {
    chainIds: [homeChainId],
    chainSelectors: [homeChainSelectorConfig.selector],
    messageSenders: [homeChainMessageSenderAddress]
  }
}

/**
 * Get the arguments for the home chain receiver.
 * The home chain receiver should contain all the selectors for the action chains
 * @param hre The hardhat runtime environment
 * @returns The arguments for the home chain receiver
 */
async function getHomeChainArguments(hre: HardhatRuntimeEnvironment): Promise<Arguments> {
  const actionNetworks = getActionNetworksFromHardhatConfig(hre.config.networks)
  const chainIds = await Promise.all(
    actionNetworks.map(async (network) => {
      return fetchChainIdFromNetwork(network)
    })
  )
  const messageSenders = chainIds.map((chainId) => getCCIPMessageSenderAddressFromDeployments(chainId))
  const chainSelectors = chainIds.map((chainId) => getCCIPSelectorConfig(chainId.toString()).selector)
  return {
    chainIds,
    chainSelectors,
    messageSenders
  }
}

const deploy: DeployFunction = async (hre) => {
  const { deployer } = await hre.getNamedAccounts()
  const { deploy } = hre.deployments
  const chainId = await hre.getChainId()
  const homeChainId = await getHomeChainIdFromHardhatConfig(hre.config.networks)

  const isHomeChain = BigInt(chainId) === homeChainId
  const ccipChainConfig = getCCIPChainConfigFromChainId(chainId)
  const { messageSenders, chainIds, chainSelectors } = isHomeChain
    ? await getHomeChainArguments(hre)
    : getActionChainArguments(homeChainId)

  await deploy('CCIPMessageReceiver', {
    from: deployer,
    args: [ccipChainConfig.router.address, messageSenders, chainIds, chainSelectors],
    log: true,
    deterministicDeployment: true
  })
}

deploy.tags = ['CCIPMessageReceiver']

export default deploy
