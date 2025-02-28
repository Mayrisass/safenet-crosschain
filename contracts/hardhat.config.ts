import '@nomicfoundation/hardhat-ethers'
import '@nomicfoundation/hardhat-toolbox'
import { getSingletonFactoryInfo } from '@safe-global/safe-singleton-factory'
import '@safe-global/safenet-nestjs-shared/dist/utils/bigint-to-string'
import 'dotenv/config'
import 'hardhat-deploy'
import { DeterministicDeploymentInfo } from 'hardhat-deploy/dist/types'
import { HardhatUserConfig, HttpNetworkUserConfig } from 'hardhat/types'

import './tasks/deployAll'
import './tasks/deployCCIPReceivers'
import './tasks/deployCCIPSenders'
import './tasks/deployContracts'
import './tasks/deploySafenetContracts'
import './tasks/deploySafenetSetup'
import './tasks/initializeAttestationHandler'
import './tasks/logDeploymentBlockNumbers'
import './tasks/transferOwnershipAfterDeployment'

const { SAFENET_MNEMONIC, SAFENET_PK, SAFENET_ETHERSCAN_API_KEY } = process.env

const DEFAULT_MNEMONIC = 'candy maple cake sugar pudding cream honey rich smooth crumble sweet treat'

const sharedNetworkConfig: HttpNetworkUserConfig = {}
if (SAFENET_PK) {
  sharedNetworkConfig.accounts = [SAFENET_PK]
} else {
  sharedNetworkConfig.accounts = {
    mnemonic: SAFENET_MNEMONIC || DEFAULT_MNEMONIC
  }
}

const deterministicDeployment = (chainId: string): DeterministicDeploymentInfo => {
  const info = getSingletonFactoryInfo(parseInt(chainId))
  if (!info) {
    throw new Error(`
      Safe factory not found for network ${chainId}. You can request a new deployment at https://github.com/safe-global/safe-singleton-factory.
    `)
  }
  return {
    factory: info.address,
    deployer: info.signerAddress,
    funding: String(BigInt(info.gasLimit) * BigInt(info.gasPrice)),
    signedTx: info.transaction
  }
}

const config: HardhatUserConfig = {
  solidity: {
    compilers: [
      {
        version: '0.8.28',
        settings: {
          optimizer: {
            enabled: true,
            runs: 10_000_000
          },
          viaIR: true
        }
      },
      {
        version: '0.7.6',
        settings: {
          optimizer: { enabled: false },
          viaIR: false
        }
      }
    ],
    overrides: {
      // Safe contracts before 1.5.0 cannot be compiled via IR pipeline
      // because of assembly memory safety issues
      'src/test/TestImports.sol': {
        version: '0.8.28',
        settings: {
          optimizer: {
            enabled: false
          },
          viaIR: false
        }
      },
      '@safe-global/safe-contracts/contracts/Safe.sol': {
        version: '0.8.28',
        settings: {
          optimizer: {
            enabled: false
          },
          viaIR: false
        }
      }
    }
  },
  networks: {
    sepolia: {
      ...sharedNetworkConfig,
      url: `https://1rpc.io/sepolia`,
      tags: ['home-chain', 'action-chain']
    },
    baseSepolia: {
      ...sharedNetworkConfig,
      url: `https://sepolia.base.org`,
      tags: ['action-chain']
    }
  },
  deterministicDeployment,
  gasReporter: {
    enabled: Boolean(process.env.SAFENET_CONTRACTS_REPORT_GAS),
    excludeContracts: ['test', 'mock']
  },
  paths: {
    sources: 'src'
  },
  namedAccounts: {
    deployer: 0
  },
  etherscan: {
    apiKey: SAFENET_ETHERSCAN_API_KEY
  }
}

export default config
