import { ethers } from 'hardhat'

import { SafenetGuard } from '../typechain-types'
import { SEVEN_DAYS } from './util/constants'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: string
  delay?: bigint
}

export async function deploy({ manager, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = await ethers.resolveAddress(manager ?? deployer)
  delay = delay ?? SEVEN_DAYS

  const SafenetGuard = await ethers.getContractFactory('SafenetGuard')
  const guard = (await deterministicDeployment(SafenetGuard, [manager, delay])) as unknown as SafenetGuard

  return {
    options: { manager, delay },
    guard
  }
}
