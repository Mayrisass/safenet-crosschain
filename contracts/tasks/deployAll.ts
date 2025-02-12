import { execSync } from 'child_process'
import { task } from 'hardhat/config'

task('deploy-all', 'Deploys and verifies Safenet contracts').setAction(async () => {
  await execSync(`npm run deploy:ccip-senders`, {
    stdio: 'inherit',
    encoding: 'utf-8'
  })
  await execSync(`npm run deploy:ccip-receivers`, {
    stdio: 'inherit',
    encoding: 'utf-8'
  })
  await execSync(`npm run deploy:safenet-contracts`, {
    stdio: 'inherit',
    encoding: 'utf-8'
  })

  // It skips the SafenetSetup contract because the contract needs to be manually edited with the correct addresses
})

export {}
