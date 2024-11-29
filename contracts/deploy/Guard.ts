import type { AddressLike, BigNumberish } from 'ethers'
import { ethers } from 'hardhat'

import { Guard__factory } from '../typechain-types/factories/src'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: AddressLike
  delay?: BigNumberish
}

const SEVEN_DAYS = 7 * 24 * 60 * 60

export async function deploy({ manager, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = manager ?? (await deployer.getAddress())
  delay = delay ?? SEVEN_DAYS

  const Guard = (await ethers.getContractFactory('src/Guard.sol:Guard')) as Guard__factory
  const guard = await deterministicDeployment(Guard, [manager, delay])

  return {
    options: { manager, delay },
    guard
  }
}
