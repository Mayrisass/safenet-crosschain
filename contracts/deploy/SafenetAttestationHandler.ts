import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  manager?: AddressLike
}

export async function deploy({ manager }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  manager = await ethers.resolveAddress(manager ?? deployer)

  const SafenetAttestationHandler = await ethers.getContractFactory('SafenetAttestationHandler')
  const attestationHandler = await deterministicDeployment(SafenetAttestationHandler, [manager])

  return {
    options: { manager },
    attestationHandler
  }
}
