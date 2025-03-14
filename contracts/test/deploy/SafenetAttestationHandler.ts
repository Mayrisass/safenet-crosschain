import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { ONE_DAY_IN_SECONDS } from '../../lib/constants'
import { SafenetAttestationHandler } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  protocolGuarantees: string
  userGuaranteesHandler: string
  messageSender: string
  messageReceiver: string
  delay?: bigint
  runner?: ContractRunner
}

export async function deploy({
  owner,
  protocolGuarantees,
  userGuaranteesHandler,
  messageSender,
  messageReceiver,
  delay,
  runner
}: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  protocolGuarantees = await ethers.resolveAddress(protocolGuarantees)
  userGuaranteesHandler = await ethers.resolveAddress(userGuaranteesHandler)
  messageSender = await ethers.resolveAddress(messageSender)
  messageReceiver = await ethers.resolveAddress(messageReceiver)
  delay = delay ?? ONE_DAY_IN_SECONDS

  const SafenetAttestationHandlerFactory = await ethers.getContractFactory('SafenetAttestationHandler')
  const factory = runner ? SafenetAttestationHandlerFactory.connect(runner) : SafenetAttestationHandlerFactory
  const attestationHandler = (await deterministicDeployment(factory, [
    owner,
    protocolGuarantees,
    userGuaranteesHandler,
    messageSender,
    messageReceiver,
    delay
  ])) as unknown as SafenetAttestationHandler

  return {
    options: { owner, protocolGuarantees, userGuaranteesHandler, messageSender, messageReceiver, delay },
    attestationHandler
  }
}
