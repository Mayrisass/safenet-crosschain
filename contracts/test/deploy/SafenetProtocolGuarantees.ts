import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { ONE_DAY_IN_SECONDS } from '../../lib/constants'
import { SafenetProtocolGuarantees } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  delay?: bigint
  chainIds?: bigint[]
  tokenAddresses?: string[]
  runner?: ContractRunner
}

export async function deploy({ owner, delay, chainIds, tokenAddresses, runner }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  delay = delay ?? ONE_DAY_IN_SECONDS
  chainIds = chainIds ?? []
  tokenAddresses = await Promise.all((tokenAddresses ?? []).map(async (address) => ethers.resolveAddress(address)))
  if (chainIds?.length !== tokenAddresses?.length) {
    throw new Error('chainIds and tokenAddresses must have the same length')
  }

  const SafenetProtocolGuarantees = await ethers.getContractFactory('SafenetProtocolGuarantees')
  const factory = runner ? SafenetProtocolGuarantees.connect(runner) : SafenetProtocolGuarantees
  const protocolGuarantees = (await deterministicDeployment(factory, [
    owner,
    delay,
    chainIds,
    tokenAddresses
  ])) as unknown as SafenetProtocolGuarantees

  return {
    options: { owner, delay },
    protocolGuarantees
  }
}
