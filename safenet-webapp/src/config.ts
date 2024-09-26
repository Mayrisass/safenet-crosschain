import { Address, Chain } from "viem"
import { baseSepolia, optimismSepolia, sepolia } from "viem/chains"

export const SAFENET_GUARD_ADDRESS = import.meta.env.VITE_SAFENET_GUARD_ADDRESS as Address

export const SAFE_ALLOWANCE_MODULE_ADDRESS = import.meta.env
  .VITE_ALLOWANCE_MODULE_ADDRESS as Address

export const SAFENET_API_URL = import.meta.env.VITE_SAFENET_API_URL as string

export const SAFENET_PROCESSOR_ADDRESSES: Record<Chain["id"], Address> = {
  [sepolia.id]: "0xe126b356879d351A97FC6fb93fcb49A7F0e43675" as Address,
  [baseSepolia.id]: "0xe126b356879d351A97FC6fb93fcb49A7F0e43675" as Address,
  [optimismSepolia.id]: "0xe126b356879d351A97FC6fb93fcb49A7F0e43675" as Address,
}
