import { baseSepolia, sepolia } from "viem/chains"

// CCIP uses completely different identifiers for chains, which they call "selectors". This module
// helpers to map between CCIP chain selectors and the actual chains.

const SEPOLIA_CHAIN_SELECTOR = 16015286601757825753n
const BASE_SEPOLIA_CHAIN_SELECTOR = 10344971235874465080n

function nameForChainSelector(chainSelector: bigint): string {
  if (chainSelector === SEPOLIA_CHAIN_SELECTOR) return "SEPOLIA"
  if (chainSelector === BASE_SEPOLIA_CHAIN_SELECTOR) return "BASE_SEPOLIA"
  throw new Error(`Unknown chain selector: ${chainSelector}`)
}

function getChainSelector({ id }: { id: number }): bigint {
  if (id === sepolia.id) return SEPOLIA_CHAIN_SELECTOR
  if (id === baseSepolia.id) return BASE_SEPOLIA_CHAIN_SELECTOR
  throw new Error(`Unsupported chain ID: ${id}`)
}

export { nameForChainSelector, getChainSelector }
