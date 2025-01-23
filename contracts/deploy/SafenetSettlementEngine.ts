import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetSettlementEngine } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  settlementEngineParams: SafenetSettlementEngine.SettlementEngineParamsStruct
  attestationHandler: AddressLike
  ccipRouter: AddressLike
  homeChainSelector: number
}

export async function deploy({
  settlementEngineParams,
  attestationHandler,
  ccipRouter,
  homeChainSelector
}: DeployOptions) {
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  ccipRouter = await ethers.resolveAddress(ccipRouter)

  const SafenetSettlementEngine = await ethers.getContractFactory('SafenetSettlementEngine')
  const settlementEngine = (await deterministicDeployment(SafenetSettlementEngine, [
    settlementEngineParams,
    attestationHandler,
    ccipRouter,
    homeChainSelector
  ])) as unknown as SafenetSettlementEngine

  return {
    options: { settlementEngineParams, attestationHandler, ccipRouter, homeChainSelector },
    settlementEngine
  }
}
