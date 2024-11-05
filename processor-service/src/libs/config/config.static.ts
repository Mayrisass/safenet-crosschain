// *************************************
// TODO Add new chains and tokens here
export const CHAINS = {
  ETHEREUM: 1,
  BASE: 8453,
  CHIADO: 10200,
  ARBITRUM: 42161,
  BASE_SEPOLIA: 84532,
  SEPOLIA: 11155111,
  OP_SEPOLIA: 11155420
}
export const TOKENS = {
  USDC: 'USDC',
  DAI: 'DAI',
  USDT: 'USDT'
}
// *************************************
// TODO Add contract addresses here
export const CONTRACT_ADDRESS_BOOK = {
  [CHAINS.ETHEREUM]: {
    MultisCall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
    CowSwapGPv2Settlement: '0x9008D19f58AAbD9eD0D60971565AA8510560ab41'
  },
  [CHAINS.ARBITRUM]: {
    MultisCall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
    CowSwapGPv2Settlement: '0x9008D19f58AAbD9eD0D60971565AA8510560ab41'
  },
  [CHAINS.SEPOLIA]: {
    MultisCall3: '0xcA11bde05977b3631167028862bE2a173976CA11',
    CowSwapGPv2Settlement: '0x9008D19f58AAbD9eD0D60971565AA8510560ab41'
  }
}

// *************************************
