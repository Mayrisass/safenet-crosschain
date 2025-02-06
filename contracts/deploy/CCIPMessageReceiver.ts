import { ethers } from 'hardhat'

import { CCIPMessageReceiver } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  router: string
  messageSenders: string[]
  chainIds: bigint[]
  chainSelectors: bigint[]
}

export async function deploy({ router, messageSenders, chainIds, chainSelectors }: DeployOptions) {
  router = await ethers.resolveAddress(router)
  const resolvedMessageSenders: string[] = []
  for (const messageSender of messageSenders) {
    resolvedMessageSenders.push(await ethers.resolveAddress(messageSender))
  }
  if (resolvedMessageSenders.length !== chainIds.length || resolvedMessageSenders.length !== chainSelectors.length) {
    throw new Error('messageSenders, chainIds, and chainSelectors must have the same length')
  }

  const CCIPMessageReceiverFactory = await ethers.getContractFactory('CCIPMessageReceiver')
  const ccipMessageReceiver = (await deterministicDeployment(CCIPMessageReceiverFactory, [
    router,
    resolvedMessageSenders,
    chainIds,
    chainSelectors
  ])) as unknown as CCIPMessageReceiver

  return {
    options: { router, resolvedMessageSenders, chainIds, chainSelectors },
    ccipMessageReceiver
  }
}
