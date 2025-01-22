import type { AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetEntryPoint } from '../typechain-types'
import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  relayer?: AddressLike
  attestationHandler: AddressLike
  messageSender: AddressLike
}

export async function deploy({ relayer, attestationHandler, messageSender }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  relayer = await ethers.resolveAddress(relayer ?? deployer)
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  messageSender = await ethers.resolveAddress(messageSender)

  const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
  const entryPoint = (await deterministicDeployment(SafenetEntryPoint, [
    relayer,
    attestationHandler,
    messageSender
  ])) as unknown as SafenetEntryPoint

  return {
    options: { relayer, attestationHandler, messageSender },
    entryPoint
  }
}
