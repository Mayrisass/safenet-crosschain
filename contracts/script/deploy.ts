import { ethers } from 'hardhat'

import { deployGuaranteeEngine, deployGuard } from '../deploy'

const { HOME_CHAIN, GUARANTEE_ENGINE_MANAGER_ADDRESS, GUARANTEE_ENGINE_DELAY, GUARD_MANAGER_ADDRESS, GUARD_DELAY } =
  process.env

async function main() {
  const { chainId } = await ethers.provider.getNetwork()
  if (chainId === BigInt(HOME_CHAIN ?? '1')) {
    const { guaranteeEngine } = await deployGuaranteeEngine({
      manager: GUARANTEE_ENGINE_MANAGER_ADDRESS,
      delay: GUARANTEE_ENGINE_DELAY
    })
    console.log(`Deployed Guarantee Engine at ${guaranteeEngine.target}`)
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
