import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetUserGuaranteesHandler } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: AddressLike
}

export async function deploy({ manager }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = await ethers.resolveAddress(manager ?? deployer)

  const SafenetUserGuaranteesHandler = await ethers.getContractFactory('SafenetUserGuaranteesHandler')
  const userGuaranteesHandler = (await deterministicDeployment(SafenetUserGuaranteesHandler, [
    manager
  ])) as unknown as SafenetUserGuaranteesHandler

  return {
    options: { manager },
    userGuaranteesHandler
  }
}
