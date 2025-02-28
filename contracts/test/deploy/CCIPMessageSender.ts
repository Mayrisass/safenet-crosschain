import { BaseWallet, ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { getCCIPChainConfigFromChainId } from '../../lib/deployment/ccip'
import { CCIPMessageSender } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  router: string
  chainIds: bigint[]
  chainSelectors: bigint[]
  runner?: ContractRunner
}

export async function deploy({ router, chainIds, chainSelectors, runner }: DeployOptions) {
  router = await ethers.resolveAddress(router)
  if (chainIds.length !== chainSelectors.length) {
    throw new Error('chainIds and chainSelectors must have the same length')
  }

  const CCIPMessageSenderFactory = await ethers.getContractFactory('CCIPMessageSender')
  const factory = runner ? CCIPMessageSenderFactory.connect(runner) : CCIPMessageSenderFactory
  const ccipMessageSender = (await deterministicDeployment(factory, [
    router,
    chainIds,
    chainSelectors
  ])) as unknown as CCIPMessageSender

  return {
    options: { router, chainIds, chainSelectors },
    ccipMessageSender
  }
}

export async function configureAndDeployMultiple(signers: readonly BaseWallet[]) {
  const chainIds = await Promise.all(
    signers.map(async (signer) => {
      const network = await signer.provider?.getNetwork()
      if (!network) {
        throw new Error('Network not found')
      }
      return BigInt(network.chainId)
    })
  )
  const chainConfigs = chainIds.map((chainId) => getCCIPChainConfigFromChainId(chainId.toString()))
  const chainSelectors = chainConfigs.map((config) => BigInt(config.chainSelector))

  const messageSenders = await Promise.all(
    signers.map(async (signer, i) =>
      deploy({
        router: chainConfigs[i].router.address,
        chainIds,
        chainSelectors,
        runner: signer
      })
    )
  )
  return messageSenders
}
