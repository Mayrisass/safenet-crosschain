import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetUserGuaranteesHandler } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  runner?: ContractRunner
}

export async function deploy({ owner, runner }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)

  const SafenetUserGuaranteesHandler = await ethers.getContractFactory('SafenetUserGuaranteesHandler')
  const factory = runner ? SafenetUserGuaranteesHandler.connect(runner) : SafenetUserGuaranteesHandler
  const userGuaranteesHandler = (await deterministicDeployment(factory, [
    owner
  ])) as unknown as SafenetUserGuaranteesHandler

  return {
    options: { owner },
    userGuaranteesHandler
  }
}
