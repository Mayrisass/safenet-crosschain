import { useReadContracts } from "wagmi"
import { useMemo } from "react"
import { Address, decodeAbiParameters } from "viem"
import { GUARD_STORAGE_SLOT, SAFE_ABI } from "../safe"
import { SAFE_SPEND_GUARD_ADDRESS } from "../safe-spend"
import { sameHexString } from "../utils"

interface IsGuardEnabledResult {
  isEnabled: boolean
  isLoading: boolean
  error: Error | null
}

function useIsGuardEnabled(safeAddress: Address): IsGuardEnabledResult {
  const { data, isLoading, error } = useReadContracts({
    contracts: [
      {
        abi: SAFE_ABI,
        address: safeAddress,
        functionName: "getStorageAt",
        args: [BigInt(GUARD_STORAGE_SLOT), 1n],
      },
    ],
  })

  const isEnabled = useMemo(() => {
    if (!data || data.length !== 1) return false

    const [storageData] = data
    if (typeof storageData?.result !== "string") return false

    const decodedAddress = decodeAbiParameters([{ type: "address" }], storageData.result)[0]
    return sameHexString(decodedAddress, SAFE_SPEND_GUARD_ADDRESS)
  }, [data])

  return { isEnabled, isLoading, error }
}

export { useIsGuardEnabled }
