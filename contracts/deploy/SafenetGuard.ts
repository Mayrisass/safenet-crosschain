import type { AddressLike, BigNumberish } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetGuard } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: AddressLike
  delay?: BigNumberish
}

const SEVEN_DAYS = 7 * 24 * 60 * 60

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
