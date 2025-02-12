import { execSync } from 'child_process'
import { task } from 'hardhat/config'

import { withoutSkippedNetworks } from '../lib/deployment/utils'

task('deploy-safenet-contracts', 'Deploys Safenet contracts').setAction(async (_, hre) => {
  const networks = withoutSkippedNetworks(hre.config.networks)

  // The home chain should be deployed first because contract on action chains depend on the home chain contracts
  const orderedDeployments = Object.keys(networks).sort((a) => {
    if (networks[a].tags.includes('home-chain')) {
      return -1
    }
    return 1
  })

  for (const network of orderedDeployments) {
    // It's not possible to pass the network to the deploy-contracts task, so we need to spawn a new process
    // with the correct network
    await execSync(`npx hardhat deploy-contracts --tags Safenet --network ${network}`, {
      stdio: 'inherit',
      encoding: 'utf-8'
    })
  }
})

export {}
