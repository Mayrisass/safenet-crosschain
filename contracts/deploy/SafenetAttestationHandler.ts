import type { AddressLike, BigNumberish } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetAttestationHandler } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: AddressLike
  protocolGuarantees?: AddressLike
  userGuaranteesHandler?: AddressLike
  delay?: BigNumberish
}

const ONE_DAY = 1 * 24 * 60 * 60

export async function deploy({ manager, protocolGuarantees, userGuaranteesHandler, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = await ethers.resolveAddress(manager ?? deployer)
  protocolGuarantees = await ethers.resolveAddress(protocolGuarantees)
  userGuaranteesHandler = await ethers.resolveAddress(userGuaranteesHandler)
  delay = delay ?? ONE_DAY

  const SafenetAttestationHandler = await ethers.getContractFactory('SafenetAttestationHandler')
  const attestationHandler = (await deterministicDeployment(SafenetAttestationHandler, [
    manager,
    protocolGuarantees,
    userGuaranteesHandler,
    delay
  ])) as unknown as SafenetAttestationHandler

  return {
    options: { manager, protocolGuarantees, userGuaranteesHandler, delay },
    attestationHandler
  }
}
