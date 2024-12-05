import { CHAINS } from '@safe-global/safenet-nestjs-shared'

// TODO: Extract this into a service and make it configurable via DB?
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
