import fs from 'fs'
import yaml from 'yaml'

import mainnetConfigs from './vendor/chainlink/mainnet_chains.json'
import testnetConfigs from './vendor/chainlink/testnet_chains.json'

type CCIPChainConfig = {
  armProxy: {
    address: string
    version: string
  }
  chainSelector: string
  feeTokens: string[]
  registryModule: {
    address: string
    version: string
  }
  router: {
    address: string
    version: string
  }
  tokenAdminRegistry: {
    address: string
    version: string
  }
}

const CHAIN_CONFIGS = [...Object.values(mainnetConfigs), ...Object.values(testnetConfigs)]

interface Selector {
  selector: string
  name: string
}

interface Config {
  selectors: Record<number, Selector>
}

const selectorsConfig = yaml.parse(fs.readFileSync('./lib/deployment/vendor/chainlink/selectors.yml', 'utf8')) as Config

/**
 * Retrieves the selector configuration for the given chainId from the static YAML file.
 * @throws Error if no selector is found for the given chainId.
 * @param chainId The chain ID for which to retrieve the selector.
 * @returns The Selector object.
 */
function getCCIPSelectorConfig(chainId: string): Selector {
  const selector = selectorsConfig.selectors[chainId]
  if (!selector) {
    throw new Error(`No CCIP selector found for chainId: ${chainId}`)
  }

  return selector
}

/**
 * Retrieves the CCIP chain config from the selector.
 * @throws Error if no chain config is found for the given selector.
 * @param selector The selector to use to retrieve the chain config.
 * @returns The chain config.
 */
function getCCIPChainConfigFromSelector(selector: string): CCIPChainConfig {
  const chainConfig = CHAIN_CONFIGS.find((config) => config.chainSelector === selector)
  if (!chainConfig) {
    throw new Error(`No CCIP chain config found for selector: ${selector}`)
  }

  return chainConfig
}

/**
 * Retrieves the CCIP chain config from the chainId.
 * @throws Error if no selector is found for the given chainId.
 * @param chainId The chain ID for which to retrieve the chain config.
 * @returns The chain config.
 */
function getCCIPChainConfigFromChainId(chainId: string): CCIPChainConfig {
  const selector = getCCIPSelectorConfig(chainId)
  if (!selector) {
    throw new Error(`No selector found for chainId: ${chainId}`)
  }

  return getCCIPChainConfigFromSelector(selector.selector)
}

export type { CCIPChainConfig }
export { getCCIPSelectorConfig, getCCIPChainConfigFromChainId, getCCIPChainConfigFromSelector }
