/* eslint-disable no-console */
import { task } from 'hardhat/config'

import {
  fetchChainIdFromNetwork,
  getContractFromDeploymentArtifacts,
  withoutSkippedNetworks
} from '../lib/deployment/utils'
import { ISafenetAttestationHandler } from '../typechain-types'

task('initialize-attestation-handler', 'Initializes attestation handler').setAction(async (_, hre) => {
  const [deployer] = await hre.ethers.getSigners()

  // Getting the chain ID of the current network (should be Home Chain passed in CLI command)
  const homeChainId = BigInt(await hre.getChainId())

  // Getting the attestation handler address from deployment artifacts
  const attestationHandlerAddress = getContractFromDeploymentArtifacts(
    'SafenetAttestationHandler',
    homeChainId
  )?.address
  if (!attestationHandlerAddress || typeof attestationHandlerAddress !== 'string') {
    throw new Error('SafenetAttestationHandler address not found, cannot initialize!')
  }

  // Getting the attestation handler instance
  const attestationHandler = (await hre.ethers.getContractAt(
    'SafenetAttestationHandler',
    attestationHandlerAddress,
    deployer
  )) as unknown as ISafenetAttestationHandler

  // Initializing the chainIds, entryPoints and settlementChannels
  const chainIds: bigint[] = []
  const entryPoints: string[] = []
  const settlementChannels: ISafenetAttestationHandler.SettlementChannelStruct[] = []

  // Getting the chainIds for all the networks
  const networks = withoutSkippedNetworks(hre.config.networks)
  for (const network of Object.values(networks)) {
    chainIds.push(await fetchChainIdFromNetwork(network))
  }

  // Getting the entryPoints and settlementChannels for all the chainIds
  for (const chainId of chainIds) {
    const entryPoint = getContractFromDeploymentArtifacts('SafenetEntryPoint', chainId)?.address as string
    const settlementEngine = getContractFromDeploymentArtifacts('SafenetSettlementEngine', chainId)?.address as string
    const messageReceiver = getContractFromDeploymentArtifacts('CCIPMessageReceiver', chainId)?.address as string
    const settlementChannel = { settlementContract: settlementEngine, messageReceiver: messageReceiver }
    entryPoints.push(entryPoint)
    settlementChannels.push(settlementChannel)
  }

  // We need to call the initializer function for all the supported chain id, with
  // their corresponding entrypoints and settlement channels
  await (await attestationHandler.connect(deployer).initializer(chainIds, entryPoints, settlementChannels)).wait()

  console.log(`Attestation handler initialized successfully!`)
})

export {}
