import '@nomicfoundation/hardhat-toolbox'
import 'dotenv/config'
import type { HardhatUserConfig } from 'hardhat/config'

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
  paths: {
    sources: 'src'
  }
}

export default config
