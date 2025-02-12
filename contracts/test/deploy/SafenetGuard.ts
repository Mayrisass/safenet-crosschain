import { ethers } from 'hardhat'

import { SEVEN_DAYS_IN_SECONDS } from '../../lib/utils'
import { SafenetGuard } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  delay?: bigint
}

export async function deploy({ owner, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  delay = delay ?? SEVEN_DAYS_IN_SECONDS

  const SafenetGuard = await ethers.getContractFactory('SafenetGuard')
  const guard = (await deterministicDeployment(SafenetGuard, [owner, delay])) as unknown as SafenetGuard

  return {
    options: { owner, delay },
    guard
  }
}
