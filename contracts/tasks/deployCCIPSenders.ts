import { execSync } from 'child_process'
import { task } from 'hardhat/config'

import { withoutSkippedNetworks } from '../lib/deployment/utils'

task('deploy-ccip-senders', 'Deploys CCIP senders').setAction(async (_, hre) => {
  const networks = withoutSkippedNetworks(hre.config.networks)

  for (const network of Object.keys(networks)) {
    // It's not possible to pass the network to the deploy-contracts task, so we need to spawn a new process
    // with the correct network
    await execSync(`npx hardhat deploy-contracts --tags CCIPMessageSender --network ${network}`, {
      stdio: 'inherit',
      encoding: 'utf-8'
    })
  }
})

export {}
