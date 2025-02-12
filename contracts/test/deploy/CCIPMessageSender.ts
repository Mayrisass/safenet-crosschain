import { ethers } from 'hardhat'

import { CCIPMessageSender } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  router: string
  chainIds: bigint[]
  chainSelectors: bigint[]
}

export async function deploy({ router, chainIds, chainSelectors }: DeployOptions) {
  router = await ethers.resolveAddress(router)
  if (chainIds.length !== chainSelectors.length) {
    throw new Error('chainIds and chainSelectors must have the same length')
  }

  const CCIPMessageSenderFactory = await ethers.getContractFactory('CCIPMessageSender')
  const ccipMessageSender = (await deterministicDeployment(CCIPMessageSenderFactory, [
    router,
    chainIds,
    chainSelectors
  ])) as unknown as CCIPMessageSender

  return {
    options: { router, chainIds, chainSelectors },
    ccipMessageSender
  }
}
