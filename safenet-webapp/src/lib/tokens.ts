import { Address, parseAbi } from "viem"
import { baseSepolia, sepolia } from "viem/chains"

const USDC_TOKEN_SEPOLIA = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238"
const USDC_TOKEN_BASE_SEPOLIA = "0x036CbD53842c5426634e7929541eC2318f3dCF7e"

const ERC20_TOKEN_ABI = parseAbi([
  "function allowance(address,address) external view returns (uint256)",
  "function approve(address,uint256) external returns (bool)",
  "function balanceOf(address) external view returns (uint256)",
  "function decimals() external view returns (uint8)",
  "function transfer(address,uint256) external returns (bool)",
])

function getUsdcTokenByChainId(chainId: number): Address {
  switch (chainId) {
    case sepolia.id:
      return USDC_TOKEN_SEPOLIA
    case baseSepolia.id:
      return USDC_TOKEN_BASE_SEPOLIA
    default:
      throw new Error(`Unsupported chainId: ${chainId}`)
  }
}

export { getUsdcTokenByChainId, ERC20_TOKEN_ABI }
