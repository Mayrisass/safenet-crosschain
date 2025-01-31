import { ethers } from 'hardhat'

import { SafenetAttestationHandler } from '../typechain-types'
import { ONE_DAY } from './util/constants'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: string
  protocolGuarantees: string
  userGuaranteesHandler: string
  messageSender: string
  messageReceiver: string
  delay?: bigint
}

export async function deploy({
  manager,
  protocolGuarantees,
  userGuaranteesHandler,
  messageSender,
  messageReceiver,
  delay
}: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = await ethers.resolveAddress(manager ?? deployer)
  protocolGuarantees = await ethers.resolveAddress(protocolGuarantees)
  userGuaranteesHandler = await ethers.resolveAddress(userGuaranteesHandler)
  messageSender = await ethers.resolveAddress(messageSender)
  messageReceiver = await ethers.resolveAddress(messageReceiver)
  delay = delay ?? ONE_DAY

  const SafenetAttestationHandler = await ethers.getContractFactory('SafenetAttestationHandler')
  const attestationHandler = (await deterministicDeployment(SafenetAttestationHandler, [
    manager,
    protocolGuarantees,
    userGuaranteesHandler,
    messageSender,
    messageReceiver,
    delay
  ])) as unknown as SafenetAttestationHandler

  return {
    options: { manager, protocolGuarantees, userGuaranteesHandler, messageSender, messageReceiver, delay },
    attestationHandler
  }
}
