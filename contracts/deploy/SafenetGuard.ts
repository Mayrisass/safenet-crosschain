import { ethers } from 'hardhat'

import { SafenetGuard } from '../typechain-types'
import { SEVEN_DAYS } from './util/constants'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  delay?: bigint
}

export async function deploy({ owner, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  delay = delay ?? SEVEN_DAYS

  const SafenetGuard = await ethers.getContractFactory('SafenetGuard')
  const guard = (await deterministicDeployment(SafenetGuard, [owner, delay])) as unknown as SafenetGuard

  return {
    options: { owner, delay },
    guard
  }
}
