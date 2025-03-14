import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { SEVEN_DAYS_IN_SECONDS } from '../../lib/constants'
import { SafenetGuard } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  delay?: bigint
  runner?: ContractRunner
}

export async function deploy({ owner, delay, runner }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  delay = delay ?? SEVEN_DAYS_IN_SECONDS

  const SafenetGuard = await ethers.getContractFactory('SafenetGuard')
  const factory = runner ? SafenetGuard.connect(runner) : SafenetGuard
  const guard = (await deterministicDeployment(factory, [owner, delay])) as unknown as SafenetGuard

  return {
    options: { owner, delay },
    guard
  }
}
