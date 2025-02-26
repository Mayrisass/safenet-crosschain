/* eslint-disable no-console */
import { task } from 'hardhat/config'

import { getContractFromDeploymentArtifacts } from '../lib/deployment/utils'
import { SafenetAttestationHandler, SafenetProtocolGuarantees } from '../typechain-types'

task('transfer-ownership-after-deployment', 'Transfers ownership after deployment').setAction(async (_, hre) => {
  const [deployer] = await hre.ethers.getSigners()

  console.log('Deployer: ', deployer.address)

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

  // Getting the protocol guarantees address from deployment artifacts
  const protocolGuaranteesAddress = getContractFromDeploymentArtifacts(
    'SafenetProtocolGuarantees',
    homeChainId
  )?.address
  if (!protocolGuaranteesAddress || typeof protocolGuaranteesAddress !== 'string') {
    throw new Error('SafenetProtocolGuarantees address not found, cannot initialize!')
  }

  // Getting the user guarantees handler address from deployment artifacts
  const userGuaranteesHandlerAddress = getContractFromDeploymentArtifacts(
    'SafenetUserGuaranteesHandler',
    homeChainId
  )?.address
  if (!userGuaranteesHandlerAddress || typeof userGuaranteesHandlerAddress !== 'string') {
    throw new Error('SafenetUserGuaranteesHandler address not found, cannot initialize!')
  }

  // Getting the attestation handler instance
  const attestationHandler = (await hre.ethers.getContractAt(
    'SafenetAttestationHandler',
    attestationHandlerAddress,
    deployer
  )) as unknown as SafenetAttestationHandler

  // Getting the protocol guarantees instance
  const protocolGuarantees = (await hre.ethers.getContractAt(
    'SafenetProtocolGuarantees',
    protocolGuaranteesAddress,
    deployer
  )) as unknown as SafenetProtocolGuarantees

  // Getting the user guarantees handler instance
  const userGuaranteesHandler = (await hre.ethers.getContractAt(
    'SafenetUserGuaranteesHandler',
    userGuaranteesHandlerAddress,
    deployer
  )) as unknown as SafenetProtocolGuarantees

  // Getting the owner address from .env
  const ownerAddress = process.env.SAFENET_TRANSFER_OWNER_ADDRESS_TASK
  if (!ownerAddress) {
    throw new Error('Owner address not found or empty in .env file!')
  }

  let currentOwner = await protocolGuarantees.owner()
  console.log(`Current Owner of Protocol Guarantees: ${currentOwner}`)

  if (currentOwner !== ownerAddress && currentOwner === deployer.address) {
    // Transfer ownership of the protocol guarantees to the owner address
    await (await protocolGuarantees.transferOwnership(ownerAddress)).wait()
    console.log(`Protocol Guarantees Ownership Transferred to ${ownerAddress}`)
  }

  currentOwner = await attestationHandler.owner()
  console.log(`Current Owner of Attestation Handler: ${currentOwner}`)

  if (currentOwner !== ownerAddress && currentOwner === deployer.address) {
    // Transfer ownership of the attestation handler to the owner address
    await (await attestationHandler.transferOwnership(ownerAddress)).wait()
    console.log(`Attestation Handler Ownership Transferred to ${ownerAddress}`)
  }

  currentOwner = await userGuaranteesHandler.owner()
  console.log(`Current Owner of User Guarantees Handler: ${currentOwner}`)

  if (currentOwner !== ownerAddress && currentOwner === deployer.address) {
    // Transfer ownership of the user guarantees handler to the owner address
    await (await userGuaranteesHandler.transferOwnership(ownerAddress)).wait()
    console.log(`User Guarantees Handler Ownership Transferred to ${ownerAddress}`)
  }
})

export {}
