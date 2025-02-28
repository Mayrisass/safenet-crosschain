/* eslint-disable no-console */
import {
  getProxyFactoryDeployments,
  getSafeSingletonDeployments,
  SingletonDeploymentV2
} from '@safe-global/safe-deployments'
import { BaseContract, Contract, ContractRunner, InterfaceAbi, TransactionReceipt } from 'ethers'

import { Safe, SafenetAttestationHandler, SafeProxyFactory } from '../typechain-types'

// The chains should be connected via CCIP:
// https://docs.chain.link/ccip/directory/testnet
const HOME_CHAIN_RPC_URL = getEnvOrThrow('SAFENET_E2E_HOME_CHAIN_RPC_URL')
const SPEND_CHAIN_RPC_URL = getEnvOrThrow('SAFENET_E2E_SPEND_CHAIN_RPC_URL')
const DEBIT_CHAIN_RPC_URL = getEnvOrThrow('SAFENET_E2E_DEBIT_CHAIN_RPC_URL')
const RUNNER_MNEMONIC_DERIVATION_PATH = process.env.SAFENET_E2E_RUNNER_MNEMONIC_DERIVATION_PATH

const ONE_MINUTE_IN_SECONDS = 60n

/**
 * Retrieves an environment variable value or throws an error if it's not set
 * @param key - The name of the environment variable to retrieve
 * @returns The value of the environment variable
 * @throws Error if the environment variable is not set
 */
function getEnvOrThrow(key: string): string {
  const value = process.env[key]
  if (!value) {
    throw new Error(`${key} is not set`)
  }
  return value
}

/**
 * Logs the chain ID and address of a contract to the console
 * @param contract - The contract instance to log information about
 * @param name - Optional name to identify the contract in the log output
 * @returns A promise that resolves when the logging is complete
 */
async function logAddress(contract: BaseContract | string, name?: string): Promise<void> {
  if (name) {
    console.log(`${name} address:`)
  }
  if (typeof contract === 'string') {
    console.log(`${contract}`)
    return
  }
  const { chainId } = (await contract.runner?.provider?.getNetwork()) ?? { chainId: 'Unknown ChainId' }
  const address = await contract.getAddress()
  console.log(`${chainId}: ${address}`)
}

/**
 * Logs the transaction hash of a transaction receipt to the console
 * @param tx - The transaction receipt to log
 * @param name - Optional name to identify the transaction in the log output
 * @returns A promise that resolves when the logging is complete
 */
async function logTransactionHash(tx: TransactionReceipt, name?: string): Promise<void> {
  if (name) {
    console.log(`${name} transaction hash:`)
  }
  console.log(`${tx.hash}`)
}

/**
 * Logs addresses of multiple contracts to the console
 * @param name - Name to identify the group of contracts
 * @param contracts - Array of contract instances to log
 * @returns A promise that resolves when the logging is complete
 */
async function logAddresses(name: string, contracts: BaseContract[]): Promise<void> {
  console.log(`${name} addresses:`)
  for (const contract of contracts) {
    await logAddress(contract)
  }
  console.log('')
}

/**
 * Logs the configuration of a SafenetAttestationHandler contract
 * @param attestationHandler - The attestation handler contract instance
 * @param chainIds - Array of chain IDs to check configuration for
 * @returns A promise that resolves when the logging is complete
 */
async function logAttestationHandlerConfiguration(
  attestationHandler: SafenetAttestationHandler,
  chainIds: readonly bigint[]
): Promise<void> {
  console.log('Attestation handler configuration:')
  console.log(`Chain IDs: ${chainIds.join(', ')}`)
  console.log(`Protocol Guarantees: ${await attestationHandler.protocolGuarantees()}`)
  console.log(`User Guarantees Handler: ${await attestationHandler.userGuaranteesHandler()}`)
  console.log(`Message Sender: ${await attestationHandler.messageSender()}`)
  console.log(`Message Receiver: ${await attestationHandler.messageReceiver()}`)

  for (const chainId of chainIds) {
    console.log(`Entry Point: ${await attestationHandler.entryPoints(chainId)}`)
    console.log(`Settlement Channel: ${await attestationHandler.settlementChannels(chainId)}`)
  }
}

/**
 * Retrieves the runner mnemonic from environment variables
 * @returns The mnemonic phrase for the test runner
 * @throws Error if SAFENET_E2E_TEST_RUNNER_MNEMONIC is not set
 */
function getRunnerMnemonic(): string {
  const runnerMnemonic = getEnvOrThrow('SAFENET_E2E_TEST_RUNNER_MNEMONIC')

  return runnerMnemonic
}

/**
 * Extracts the ABI from a singleton deployment artifact
 * @param artifact - The singleton deployment artifact
 * @returns The contract ABI
 */
function getAbiFromArtifact(artifact: SingletonDeploymentV2) {
  return artifact.abi
}

/**
 * Gets the deployed contract address for a specific chain from a deployment artifact
 * @param artifact - The singleton deployment artifact
 * @param chainId - The chain ID to get the address for
 * @returns The deployed contract address
 */
function getAddressFromArtifact(artifact: SingletonDeploymentV2, chainId: bigint): string {
  let address = artifact.networkAddresses[chainId.toString()]
  if (Array.isArray(address)) {
    address = address[0]
  }

  return address
}

/**
 * Retrieves the Safe Proxy Factory deployment artifact for a specific chain
 * @param chainId - The chain ID to get the deployment for
 * @returns The singleton deployment artifact
 * @throws Error if no deployment is found for the chain ID
 */
function getSafeProxyFactoryArtifact(chainId: bigint): SingletonDeploymentV2 {
  const deployments = getProxyFactoryDeployments({
    network: chainId.toString()
  })

  if (!deployments) {
    throw new Error(`No proxy factory deployments found for chainId: ${chainId}`)
  }

  return deployments
}

/**
 * Retrieves the Safe Singleton deployment artifact for a specific chain
 * @param chainId - The chain ID to get the deployment for
 * @returns The singleton deployment artifact
 * @throws Error if no deployment is found for the chain ID
 */
function getSafeSingletonArtifact(chainId: bigint): SingletonDeploymentV2 {
  const deployments = getSafeSingletonDeployments({
    network: chainId.toString()
  })

  if (!deployments) {
    throw new Error(`No safe singleton deployments found for chainId: ${chainId}`)
  }

  return deployments
}

/**
 * Creates a contract instance at a specific address
 * @param address - The contract address
 * @param abi - The contract ABI
 * @param runner - The contract runner (signer or provider)
 * @returns A contract instance of type T
 */
function getContractAt<T extends BaseContract>(address: string, abi: InterfaceAbi, runner: ContractRunner): T {
  return new Contract(address, abi, runner) as unknown as T
}

/**
 * Gets a Safe Proxy Factory contract instance for a specific chain
 * @param chainId - The chain ID where the contract is deployed
 * @param runner - The contract runner (signer or provider)
 * @returns A SafeProxyFactory contract instance
 */
function getSafeProxyFactory(chainId: bigint, runner: ContractRunner): SafeProxyFactory {
  const artifact = getSafeProxyFactoryArtifact(chainId)
  const address = getAddressFromArtifact(artifact, chainId)
  const abi = getAbiFromArtifact(artifact)
  return getContractAt<SafeProxyFactory>(address, abi, runner)
}

/**
 * Gets a Safe Singleton contract instance for a specific chain
 * @param chainId - The chain ID where the contract is deployed
 * @param runner - The contract runner (signer or provider)
 * @returns A Safe contract instance
 */
function getSafeSingleton(chainId: bigint, runner: ContractRunner): Safe {
  const artifact = getSafeSingletonArtifact(chainId)
  const address = getAddressFromArtifact(artifact, chainId)
  const abi = getAbiFromArtifact(artifact)
  return getContractAt<Safe>(address, abi, runner)
}

export {
  HOME_CHAIN_RPC_URL,
  SPEND_CHAIN_RPC_URL,
  DEBIT_CHAIN_RPC_URL,
  ONE_MINUTE_IN_SECONDS,
  RUNNER_MNEMONIC_DERIVATION_PATH,
  getSafeProxyFactory,
  getSafeSingleton,
  getRunnerMnemonic,
  logAddress,
  logTransactionHash,
  logAddresses,
  logAttestationHandlerConfiguration
}
