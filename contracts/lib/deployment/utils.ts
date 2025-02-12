import { JsonRpcProvider } from 'ethers'
import fs from 'fs'
import { NetworkConfig, NetworksConfig } from 'hardhat/types'
import path from 'path'

/**
 * We cannot use production deployment scripts with these networks because CCIP is not available on them.
 * But they're always a part of the hardhat config, even if they're not specified.
 */
const SKIPPED_NETWORKS = ['hardhat', 'localhost']

/**
 * Fetches the chainId from the given network URL.
 * @param url - The URL of the network to fetch the chainId from.
 * @returns The chainId of the network.
 */
async function fetchChainId(url: string): Promise<bigint> {
  const provider = new JsonRpcProvider(url)
  return provider.getNetwork().then((network) => network.chainId)
}

/**
 * Returns a new object containing only production networks, filtering skipped networks by name.
 * @param networks - The networks to filter.
 * @returns A new object containing only the networks that are not skipped.
 */
function withoutSkippedNetworks(networks: NetworksConfig): Record<string, NetworkConfig> {
  return Object.fromEntries(Object.entries(networks).filter(([networkName]) => !SKIPPED_NETWORKS.includes(networkName)))
}

/**
 * Returns the chainId of the home chain from the hardhat config.
 * @throws Error if no home chain is found or if multiple home chains are found.
 * @param networks - The networks to search in.
 * @returns The chainId of the home chain.
 */
async function getHomeChainIdFromHardhatConfig(networks: NetworksConfig): Promise<bigint> {
  const homeChain = Object.values(withoutSkippedNetworks(networks)).filter((network) =>
    network.tags.includes('home-chain')
  )
  if (homeChain.length === 0) {
    throw new Error('Home chain not found')
  }
  if (homeChain.length > 1) {
    throw new Error('Multiple home chains found')
  }

  return fetchChainIdFromNetwork(homeChain[0])
}

/**
 * Returns the action networks from the hardhat config.
 * @param networks - The networks to search in.
 * @returns The action networks.
 */
function getActionNetworksFromHardhatConfig(
  networks: NetworksConfig
): Exclude<NetworkConfig, 'hardhat' | 'localhost'>[] {
  return Object.values(withoutSkippedNetworks(networks)).filter((network) => network.tags.includes('action-chain'))
}

/**
 * Fetches the chainId from a hardhat network config.
 * @throws Error if the network does not have a url.
 * @param network - The network to fetch the chainId from.
 * @returns The chainId of the network.
 */
async function fetchChainIdFromNetwork(network: NetworkConfig) {
  if (!('url' in network)) {
    throw new Error(`No url found for network: ${network}`)
  }

  return fetchChainId(network.url)
}

/**
 * Returns the contract from the deployment artifacts for the given chainId.
 * @throws Error if the deployments directory is not found or if the contract is not found for the given chainId.
 * @param contractName - The name of the contract to get.
 * @param chainId - The chainId of the contract to get.
 * @returns The contract from the deployment artifacts.
 */
function getContractFromDeploymentArtifacts(
  contractName: string,
  chainId: bigint
): Record<string, unknown> | undefined {
  const deploymentsDir = path.join(__dirname, '..', '..', 'deployments')
  if (!fs.existsSync(deploymentsDir)) {
    throw new Error('Deployments directory not found')
  }

  const deploymentArtifacts = fs.readdirSync(deploymentsDir)
  for (const chainFolder of deploymentArtifacts) {
    const folderChainId = fs.readFileSync(path.join(deploymentsDir, chainFolder, '.chainId'), 'utf8')
    if (BigInt(folderChainId) === chainId) {
      if (fs.existsSync(path.join(deploymentsDir, chainFolder, `${contractName}.json`))) {
        const contractArtifact = fs.readFileSync(path.join(deploymentsDir, chainFolder, `${contractName}.json`), {
          encoding: 'utf-8'
        })
        return JSON.parse(contractArtifact)
      }
    }
  }

  throw new Error(`Contract ${contractName} not found for chainId: ${chainId}`)
}

/**
 * Returns the address of the CCIP message sender from the deployment artifacts for the given chainId.
 * @throws Error if the CCIP message sender is not found for the given chainId.
 * @param chainId - The chainId of the CCIP message sender to get.
 * @returns The address of the CCIP message sender.
 */
function getCCIPMessageSenderAddressFromDeployments(chainId: bigint): string {
  const ccipMessageSender = getContractFromDeploymentArtifacts('CCIPMessageSender', chainId)
  if (!ccipMessageSender || !('address' in ccipMessageSender) || typeof ccipMessageSender.address !== 'string') {
    throw new Error(`CCIPMessageSender not found for chainId: ${chainId}`)
  }

  return ccipMessageSender.address
}

/**
 * Returns the address of the CCIP message receiver from the deployment artifacts for the given chainId.
 * @throws Error if the CCIP message receiver is not found for the given chainId.
 * @param chainId - The chainId of the CCIP message receiver to get.
 * @returns The address of the CCIP message receiver.
 */
function getCCIPMessageReceiverAddressFromDeployments(chainId: bigint): string {
  const ccipMessageReceiver = getContractFromDeploymentArtifacts('CCIPMessageReceiver', chainId)
  if (!ccipMessageReceiver || !('address' in ccipMessageReceiver) || typeof ccipMessageReceiver.address !== 'string') {
    throw new Error(`CCIPMessageReceiver not found for chainId: ${chainId}`)
  }

  return ccipMessageReceiver.address
}

export {
  SKIPPED_NETWORKS,
  fetchChainIdFromNetwork,
  getContractFromDeploymentArtifacts,
  getActionNetworksFromHardhatConfig,
  getHomeChainIdFromHardhatConfig,
  withoutSkippedNetworks,
  getCCIPMessageSenderAddressFromDeployments,
  getCCIPMessageReceiverAddressFromDeployments
}
