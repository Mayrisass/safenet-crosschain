import { useReadContract } from "wagmi"
import { Address } from "viem"
import { ENTRY_POINT_ADDRESS, ENTRY_POINT_ABI } from "../erc-4337"

interface Get4337NonceResult {
  nonce: bigint
  isLoading: boolean
  error: Error | null
}

function use4337Nonce(safeAddress: Address, key: bigint = 0n): Get4337NonceResult {
  const { data, isLoading, error } = useReadContract({
    abi: ENTRY_POINT_ABI,
    address: ENTRY_POINT_ADDRESS,
    functionName: "getNonce",
    args: [safeAddress, key],
  })

  return { nonce: data ?? 0n, isLoading, error }
}

export { use4337Nonce }
