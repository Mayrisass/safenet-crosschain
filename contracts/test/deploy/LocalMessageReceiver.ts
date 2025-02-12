import { ethers } from 'hardhat'

import { LocalMessageReceiver } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  messageSender: string
}

export async function deploy({ messageSender }: DeployOptions) {
  messageSender = await ethers.resolveAddress(messageSender)

  const LocalMessageReceiver = await ethers.getContractFactory('LocalMessageReceiver')
  const messageReceiver = (await deterministicDeployment(LocalMessageReceiver, [
    messageSender
  ])) as unknown as LocalMessageReceiver

  return {
    options: { messageSender },
    messageReceiver
  }
}
