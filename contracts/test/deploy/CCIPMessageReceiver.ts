import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { CCIPMessageReceiver } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  router: string
  messageSenders: string[]
  chainIds: bigint[]
  chainSelectors: bigint[]
  runner?: ContractRunner
}

export async function deploy({ router, messageSenders, chainIds, chainSelectors, runner }: DeployOptions) {
  router = await ethers.resolveAddress(router)
  messageSenders = await Promise.all(messageSenders.map(async (sender) => await ethers.resolveAddress(sender)))
  if (messageSenders.length !== chainIds.length || messageSenders.length !== chainSelectors.length) {
    throw new Error('messageSenders, chainIds, and chainSelectors must have the same length')
  }

  const CCIPMessageReceiverFactory = await ethers.getContractFactory('CCIPMessageReceiver')
  const factory = runner ? CCIPMessageReceiverFactory.connect(runner) : CCIPMessageReceiverFactory
  const ccipMessageReceiver = (await deterministicDeployment(factory, [
    router,
    messageSenders,
    chainIds,
    chainSelectors
  ])) as unknown as CCIPMessageReceiver

  return {
    options: { router, messageSenders, chainIds, chainSelectors },
    ccipMessageReceiver
  }
}
