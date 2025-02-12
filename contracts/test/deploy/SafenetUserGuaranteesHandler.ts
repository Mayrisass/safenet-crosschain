import { ethers } from 'hardhat'

import { SafenetUserGuaranteesHandler } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
}

export async function deploy({ owner }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)

  const SafenetUserGuaranteesHandler = await ethers.getContractFactory('SafenetUserGuaranteesHandler')
  const userGuaranteesHandler = (await deterministicDeployment(SafenetUserGuaranteesHandler, [
    owner
  ])) as unknown as SafenetUserGuaranteesHandler

  return {
    options: { owner },
    userGuaranteesHandler
  }
}
