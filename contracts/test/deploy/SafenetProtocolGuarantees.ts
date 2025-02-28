import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetProtocolGuarantees } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  delay?: bigint
  runner?: ContractRunner
}

const ONE_DAY_IN_SECONDS = BigInt(24 * 60 * 60)

export async function deploy({ owner, delay, runner }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  delay = delay ?? ONE_DAY_IN_SECONDS

  const SafenetProtocolGuarantees = await ethers.getContractFactory('SafenetProtocolGuarantees')
  const factory = runner ? SafenetProtocolGuarantees.connect(runner) : SafenetProtocolGuarantees
  const protocolGuarantees = (await deterministicDeployment(factory, [
    owner,
    delay
  ])) as unknown as SafenetProtocolGuarantees

  return {
    options: { owner, delay },
    protocolGuarantees
  }
}
