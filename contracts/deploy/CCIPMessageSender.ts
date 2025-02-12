import { DeployFunction } from 'hardhat-deploy/types'
import { HardhatRuntimeEnvironment } from 'hardhat/types'

import { getCCIPChainConfigFromChainId, getCCIPSelectorConfig } from '../lib/deployment/ccip'
import {
  fetchChainIdFromNetwork,
  getActionNetworksFromHardhatConfig,
  getHomeChainIdFromHardhatConfig
} from '../lib/deployment/utils'

type Arguments = {
  chainIds: bigint[]
  chainSelectors: string[]
}

/**
 * Get the arguments for the action chain sender.
 * It only needs to send messages to the home chain,
 * so the action chain sender should contain only the selector for the home chain
 * @param homeChainId The chainId of the home chain
 * @returns The arguments for the action chain sender
 */
function getActionChainArguments(homeChainId: bigint): Arguments {
  const selectorConfig = getCCIPSelectorConfig(homeChainId.toString())
  if (!selectorConfig) {
    throw new Error(`No selector config found for chainId: ${homeChainId}`)
  }

  return {
    chainIds: [homeChainId],
    chainSelectors: [selectorConfig.selector]
  }
}

/**
 * Get the arguments for the home chain sender.
 * The home chain sender should contain all the selectors for the action chains
 * @param hre The hardhat runtime environment
 * @returns The arguments for the home chain sender
 */
async function getHomeChainArguments(hre: HardhatRuntimeEnvironment): Promise<Arguments> {
  const actionNetworks = getActionNetworksFromHardhatConfig(hre.config.networks)
  const chainIds = await Promise.all(
    actionNetworks.map(async (network) => {
      return fetchChainIdFromNetwork(network)
    })
  )
  const chainSelectors = chainIds.map((chainId) => {
    const selectorConfig = getCCIPSelectorConfig(chainId.toString())
    if (!selectorConfig) {
      throw new Error(`No selector config found for chainId: ${chainId}`)
    }
    return selectorConfig.selector
  })

  if (chainIds.length === 0) {
    throw new Error('No action chains found')
  }

  return {
    chainIds,
    chainSelectors
  }
}

const deploy: DeployFunction = async (hre) => {
  const { deployer } = await hre.getNamedAccounts()
  const { deploy } = hre.deployments
  const chainId = await hre.getChainId()

  const homeChainId = await getHomeChainIdFromHardhatConfig(hre.config.networks)
  const isHomeChain = BigInt(chainId) === homeChainId
  const ccipChainConfig = getCCIPChainConfigFromChainId(chainId)
  if (!ccipChainConfig) {
    throw new Error(`No CCIP chain config found for chainId: ${chainId}`)
  }

  // The home chain sender should contain all the selectors for the action chains
  // The action chain senders should contain only the selector for the home chain
  // Because it only needs to send messages to the home chain
  const { chainIds, chainSelectors } = isHomeChain
    ? await getHomeChainArguments(hre)
    : getActionChainArguments(homeChainId)
  if (chainIds.length === 0 || chainSelectors.length === 0 || chainIds.length !== chainSelectors.length) {
    throw new Error('Chain ids and chain selectors must have the same length')
  }

  await deploy('CCIPMessageSender', {
    from: deployer,
    args: [ccipChainConfig.router.address, chainIds, chainSelectors],
    log: true,
    deterministicDeployment: true
  })
}

deploy.tags = ['CCIPMessageSender']

export default deploy
