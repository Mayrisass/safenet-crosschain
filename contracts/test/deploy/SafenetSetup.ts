import { ethers } from 'hardhat'

import { SafenetSetup } from '../../typechain-types'
import { deterministicDeployment } from '../deploy/util/create2'

export async function deploy() {
  const SafenetSetupFactory = await ethers.getContractFactory('SafenetSetup')
  const safenetSetup = (await deterministicDeployment(SafenetSetupFactory, [])) as unknown as SafenetSetup

  return {
    safenetSetup
  }
}
