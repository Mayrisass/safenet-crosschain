import { ethers } from 'hardhat'

import { SafenetSettlementEngine } from '../typechain-types'
import { HOME_CHAIN_ID, ONE_DAY } from './util/constants'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  settlementEngineParams?: SafenetSettlementEngine.SettlementEngineParamsStruct
  attestationHandler: string
  homeChainId?: bigint
  messageReceiver: string
}

const DEFAULT_PARAMS: SafenetSettlementEngine.SettlementEngineParamsStruct = {
  proofPeriod: ONE_DAY,
  initPeriod: ONE_DAY,
  challengePeriod: ONE_DAY,
  executionPeriod: ONE_DAY,
  collateral: ethers.parseEther('0.1')
}

export async function deploy({
  settlementEngineParams = DEFAULT_PARAMS,
  attestationHandler,
  homeChainId,
  messageReceiver
}: DeployOptions) {
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  homeChainId = homeChainId ?? HOME_CHAIN_ID
  messageReceiver = await ethers.resolveAddress(messageReceiver)

  const SafenetSettlementEngine = await ethers.getContractFactory('SafenetSettlementEngine')
  const settlementEngine = (await deterministicDeployment(SafenetSettlementEngine, [
    settlementEngineParams,
    attestationHandler,
    homeChainId,
    messageReceiver
  ])) as unknown as SafenetSettlementEngine

  return {
    options: { settlementEngineParams, attestationHandler, homeChainId, messageReceiver },
    settlementEngine
  }
}
