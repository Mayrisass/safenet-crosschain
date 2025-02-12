/* eslint-disable no-console */
import fs from 'fs'
import { task } from 'hardhat/config'
import path from 'path'

// This task only works if the deployment artifacts contain the receipt with the block number
// This will not work if someone else deployed the contracts because
// Hardhat-deploy only saves it on the deployer machine, because it's impossible to look up
// without an external service or doing a binary search over the block numbers
task('log-deployment-block-numbers', 'Logs the deployment block numbers of the contracts').setAction(async (_, __) => {
  // The functions in the hardhat deployments API are network dependent, so we need to read the deployments
  // from the deployments directory
  const deploymentsDirectory = path.join(__dirname, '../deployments')
  if (!fs.existsSync(deploymentsDirectory)) {
    throw new Error('Deployments directory does not exist')
  }
  const networks = fs.readdirSync(deploymentsDirectory)
  for (const network of networks) {
    const deployments = fs.readdirSync(path.join(deploymentsDirectory, network))
    for (const deployment of deployments) {
      if (!deployment.endsWith('.json')) {
        continue
      }

      const deploymentData = JSON.parse(fs.readFileSync(path.join(deploymentsDirectory, network, deployment), 'utf8'))
      if (!deploymentData.receipt) {
        console.log(`${deployment} on ${network} at ${deploymentData.address} has no receipt`)
        continue
      }

      console.log(
        `${deployment} on ${network} at ${deploymentData.address} deployed at block ${deploymentData.receipt.blockNumber}`
      )
    }

    console.log('========================\n')
  }
})

export {}
