import { ContractRunner } from 'ethers'
import { ethers } from 'hardhat'

import { MintableERC20 } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  symbol: string
  decimals?: number
  runner?: ContractRunner
}

export async function deploy({ symbol, decimals, runner }: DeployOptions) {
  decimals = decimals ?? 18

  const MintableERC20Factory = await ethers.getContractFactory('MintableERC20')
  const factory = runner ? MintableERC20Factory.connect(runner) : MintableERC20Factory
  const token = (await deterministicDeployment(factory, [symbol, decimals])) as unknown as MintableERC20

  return {
    options: { symbol, decimals },
    token
  }
}
