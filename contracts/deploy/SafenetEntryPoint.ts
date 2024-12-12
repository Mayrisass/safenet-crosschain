import type { AddressLike, BigNumberish } from 'ethers'
import { ethers } from 'hardhat'

import { deterministicDeployment } from './util/create2'

export type DeployOptions = {
  relayer?: AddressLike
  attestationHandler: AddressLike
  homeChainId: BigNumberish
  messenger: AddressLike
}

export async function deploy({ relayer, attestationHandler, homeChainId, messenger }: DeployOptions) {
  const [deployer] = await ethers.getSigners()

  relayer = await ethers.resolveAddress(relayer ?? deployer)
  attestationHandler = await ethers.resolveAddress(attestationHandler)
  messenger = await ethers.resolveAddress(messenger)

  const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
  const entryPoint = await deterministicDeployment(SafenetEntryPoint, [
    relayer,
    attestationHandler,
    homeChainId,
    messenger
  ])

  return {
    options: { relayer, attestationHandler, homeChainId, messenger },
    entryPoint
  }
}
