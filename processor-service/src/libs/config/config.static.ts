import { Address } from 'viem'
import { z } from 'zod'

/**
 * TODO: Extend ConfigService to load these properties
 */

// SUPORTED SOURCE CHAINS
export const SUPPORTED_SOURCE_CHAINS = {
  SEPOLIA: 11155111
}
export const supportedSourceChains = z.nativeEnum(SUPPORTED_SOURCE_CHAINS)

// SUPORTED DESTINATION CHAINS
export const SUPPORTED_DESTINATION_CHAINS = {
  BASE_SEPOLIA: 84532,
  OP_SEPOLIA: 11155420
}
export const supportedDestinationChains = z.nativeEnum(SUPPORTED_DESTINATION_CHAINS)

// SUPORTED CHAINS
export const SUPPORTED_CHAINS = {
  ...SUPPORTED_SOURCE_CHAINS,
  ...SUPPORTED_DESTINATION_CHAINS
}
export const supportedChains = z.nativeEnum(SUPPORTED_CHAINS)

// RPC_ENDPOINTS
export const RPC_ENDPOINTS: { [chainId: number]: string } = {
  [SUPPORTED_CHAINS.SEPOLIA]: 'https://rpc.sepolia.org',
  [SUPPORTED_CHAINS.BASE_SEPOLIA]: 'https://sepolia.base.org',
  [SUPPORTED_CHAINS.OP_SEPOLIA]: 'https://optimism-sepolia.drpc.org'
}

// TOKENS
export const supportedTokenSchema = z.enum(['USDC'])
export type SupportedToken = z.infer<typeof supportedTokenSchema>

export const SUPPORTED_TOKENS: {
  [token in SupportedToken]: { [chainId: number]: Address }
} = {
  USDC: {
    [SUPPORTED_CHAINS.SEPOLIA]: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
    [SUPPORTED_CHAINS.BASE_SEPOLIA]: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    [SUPPORTED_CHAINS.OP_SEPOLIA]: '0x5fd84259d66Cd46123540766Be93DFE6D43130D7'
  }
}
