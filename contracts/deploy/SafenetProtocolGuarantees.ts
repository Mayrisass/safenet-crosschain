import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetProtocolGuarantees } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  DAO?: AddressLike
  delay?: bigint
}

const ONE_DAY_IN_SECONDS = BigInt(24 * 60 * 60)

export async function deploy({ DAO, delay }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  DAO = await ethers.resolveAddress(DAO ?? deployer)
  delay = delay ?? ONE_DAY_IN_SECONDS

  const SafenetProtocolGuarantees = await ethers.getContractFactory('SafenetProtocolGuarantees')
  const protocolGuarantees = (await deterministicDeployment(SafenetProtocolGuarantees, [
    DAO,
    delay
  ])) as unknown as SafenetProtocolGuarantees

  return {
    options: { DAO, delay },
    protocolGuarantees
  }
}
