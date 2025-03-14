import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { ONE_DAY_IN_SECONDS } from '../../lib/constants'
import { SafenetSettlementEngine } from '../../typechain-types'
import { DEFAULT_HOME_CHAIN_ID } from './util/constants'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  settlementEngineParams?: SafenetSettlementEngine.SettlementEngineParamsStruct
  attestationHandler: string
  homeChainId?: bigint
  messageReceiver: string
  runner?: ContractRunner
}

const DEFAULT_PARAMS: SafenetSettlementEngine.SettlementEngineParamsStruct = {
  proofPeriod: ONE_DAY_IN_SECONDS,
  initPeriod: ONE_DAY_IN_SECONDS,
  challengePeriod: ONE_DAY_IN_SECONDS,
  executionPeriod: ONE_DAY_IN_SECONDS,
  collateral: ethers.parseEther('0.1')
}

export async function deploy({
  settlementEngineParams = DEFAULT_PARAMS,
  attestationHandler,
  homeChainId,
  messageReceiver,
  runner
}: DeployOptions) {
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  homeChainId = homeChainId ?? DEFAULT_HOME_CHAIN_ID
  messageReceiver = await ethers.resolveAddress(messageReceiver)

  const SafenetSettlementEngine = await ethers.getContractFactory('SafenetSettlementEngine')
  const factory = runner ? SafenetSettlementEngine.connect(runner) : SafenetSettlementEngine
  const settlementEngine = (await deterministicDeployment(factory, [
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
