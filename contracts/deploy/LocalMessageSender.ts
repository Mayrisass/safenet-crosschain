import { ethers } from 'hardhat'

import { deterministicDeployment } from './util/create2'

export async function deploy() {
  const LocalMessageSender = await ethers.getContractFactory('LocalMessageSender')
  const messageSender = await deterministicDeployment(LocalMessageSender, [])

  return {
    messageSender
  }
}
