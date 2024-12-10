import type { AddressLike, BigNumberish } from 'ethers'
import { ethers } from 'hardhat'

import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: AddressLike
  delay?: BigNumberish
}

const ONE_DAY = 1 * 24 * 60 * 60

export async function deploy({ manager, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = await ethers.resolveAddress(manager ?? deployer)
  delay = delay ?? ONE_DAY

  const SafenetGuaranteeEngine = await ethers.getContractFactory('SafenetGuaranteeEngine')
  const guaranteeEngine = await deterministicDeployment(SafenetGuaranteeEngine, [manager, delay])

  return {
    options: { manager, delay },
    guaranteeEngine
  }
}
