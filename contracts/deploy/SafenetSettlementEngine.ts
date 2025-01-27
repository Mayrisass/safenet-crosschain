import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetSettlementEngine } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  settlementEngineParams?: SafenetSettlementEngine.SettlementEngineParamsStruct
  attestationHandler: AddressLike
  ccipRouter: AddressLike
  homeChainSelector?: bigint
}

const DEFAULT_PARAMS: SafenetSettlementEngine.SettlementEngineParamsStruct = {
  proofPeriod: 86400, // 1 day
  initPeriod: 86400, // 1 day
  challengePeriod: 86400, // 1 day
  executionPeriod: 86400, // 1 day
  collateral: ethers.parseEther('0.1')
}

export async function deploy({
  settlementEngineParams = DEFAULT_PARAMS,
  attestationHandler,
  ccipRouter,
  homeChainSelector = 5009297550715157269n // mainnet: https://docs.chain.link/ccip/directory/mainnet/chain/mainnet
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
