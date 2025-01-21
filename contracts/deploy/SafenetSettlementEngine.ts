import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetSettlementEngine } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  settlementEngineParams: SafenetSettlementEngine.SettlementEngineParamsStruct
  settlementReceiver: AddressLike
  attestationHandler: AddressLike
  ccipRouter: AddressLike
  homeChainSelector: number
}

export async function deploy({
  settlementEngineParams,
  settlementReceiver,
  attestationHandler,
  ccipRouter,
  homeChainSelector
}: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  settlementReceiver = await ethers.resolveAddress(settlementReceiver ?? deployer)
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  ccipRouter = await ethers.resolveAddress(ccipRouter)

  const SafenetSettlementEngine = await ethers.getContractFactory('SafenetSettlementEngine')
  const settlementEngine = (await deterministicDeployment(SafenetSettlementEngine, [
    settlementEngineParams,
    settlementReceiver,
    attestationHandler,
    ccipRouter,
    homeChainSelector
  ])) as unknown as SafenetSettlementEngine

  return {
    options: { settlementEngineParams, settlementReceiver, attestationHandler, ccipRouter, homeChainSelector },
    settlementEngine
  }
}
