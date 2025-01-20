import '@nomicfoundation/hardhat-toolbox'
import '@safe-global/safenet-nestjs-shared/dist/utils/bigint-to-string'
import 'dotenv/config'
import { HardhatUserConfig } from 'hardhat/types'

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.28',
    settings: {
      optimizer: {
        enabled: true,
        runs: 10_000_000
      },
      viaIR: true
    }
  },
  gasReporter: {
    enabled: process.env.SAFENET_CONTRACTS_REPORT_GAS ? true : false
  },
  paths: {
    sources: 'src'
  }
}

export default config
