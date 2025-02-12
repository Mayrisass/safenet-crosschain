import { DeployFunction } from 'hardhat-deploy/types'

const deploy: DeployFunction = async function ({ getNamedAccounts, deployments }) {
  const { deploy } = deployments
  const { deployer } = await getNamedAccounts()

  await deploy('SafenetSetup', {
    from: deployer,
    args: [],
    log: true,
    deterministicDeployment: true
  })
}

deploy.tags = ['SafenetSetup']

export default deploy
