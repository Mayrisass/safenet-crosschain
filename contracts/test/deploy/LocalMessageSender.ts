import { ethers } from 'hardhat'

import { LocalMessageSender } from '../../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  owner?: string
  messageFee?: bigint
}

export async function deploy({ owner, messageFee }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  owner = await ethers.resolveAddress(owner ?? deployer)
  messageFee = messageFee ?? 0n

  const LocalMessageSender = await ethers.getContractFactory('LocalMessageSender')
  const messageSender = (await deterministicDeployment(LocalMessageSender, [
    owner,
    messageFee
  ])) as unknown as LocalMessageSender

  return {
    options: { owner, messageFee },
    messageSender
  }
}
