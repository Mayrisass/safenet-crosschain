import { ethers } from 'hardhat'

import {
  deployGuaranteeEngine,
  deployGuard,
  deployLocalMessageSender,
  deployAttestationHandler,
  deployEntryPoint
} from '../deploy'

const { HOME_CHAIN, SAFE_DAO, GUARANTEE_ENGINE_DELAY, GUARD_MANAGER_ADDRESS, GUARD_DELAY } = process.env

async function main() {
  const { chainId } = await ethers.provider.getNetwork()
  if (chainId === BigInt(HOME_CHAIN ?? '1')) {
    const { guaranteeEngine } = await deployGuaranteeEngine({
      manager: SAFE_DAO,
      delay: GUARANTEE_ENGINE_DELAY
    })
    console.log(`Deployed Guarantee Engine at ${guaranteeEngine.target}`)

    const { attestationHandler } = await deployAttestationHandler({
      manager: SAFE_DAO
    })
    console.log(`Deployed Attestation Handler at ${attestationHandler.target}`)

    const { messageSender } = await deployLocalMessageSender()
    const { entryPoint } = await deployEntryPoint({ attestationHandler, messageSender })
    console.log(`Deployed Entry Point at ${entryPoint.target} with message sender ${messageSender.target}`)
  } else {
    // TODO deploy bridged message sender and entry point
  }

  const { guard } = await deployGuard({
    manager: GUARD_MANAGER_ADDRESS,
    delay: GUARD_DELAY
  })
  console.log(`Deployed Guard at ${guard.target}`)
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
