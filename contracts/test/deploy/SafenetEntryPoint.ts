import { ethers } from 'hardhat'

import { SafenetEntryPoint } from '../../typechain-types'
import { DEFAULT_HOME_CHAIN_ID } from './util/constants'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  relayer?: string
  attestationHandler: string
  homeChainId?: bigint
  messageSender: string
  messageReceiver: string
}

export async function deploy({
  relayer,
  attestationHandler,
  homeChainId,
  messageSender,
  messageReceiver
}: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  relayer = await ethers.resolveAddress(relayer ?? deployer)
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  homeChainId = homeChainId ?? DEFAULT_HOME_CHAIN_ID
  messageSender = await ethers.resolveAddress(messageSender)
  messageReceiver = await ethers.resolveAddress(messageReceiver)

  const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
  const entryPoint = (await deterministicDeployment(SafenetEntryPoint, [
    relayer,
    attestationHandler,
    homeChainId,
    messageSender,
    messageReceiver
  ])) as unknown as SafenetEntryPoint

  return {
    options: { relayer, attestationHandler, homeChainId, messageSender, messageReceiver },
    entryPoint
  }
}
