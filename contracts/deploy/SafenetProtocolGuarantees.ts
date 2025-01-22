import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetProtocolGuarantees } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  DAO?: AddressLike
}

export async function deploy({ DAO }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  DAO = await ethers.resolveAddress(DAO ?? deployer)

  const SafenetProtocolGuarantees = await ethers.getContractFactory('SafenetProtocolGuarantees')
  const protocolGuarantees = (await deterministicDeployment(SafenetProtocolGuarantees, [
    DAO
  ])) as unknown as SafenetProtocolGuarantees

  return {
    options: { DAO },
    protocolGuarantees
  }
}
