import { Address } from "viem"
import { useState } from "react"
import { useSafeAppsSDK } from "@safe-global/safe-apps-react-sdk"
import { enableSafenet } from "../lib/safenet"
import { Button } from "@/components/ui/button"

function EnableSafenet({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  const { sdk } = useSafeAppsSDK()
  const [safeTxHash, setSafeTxHash] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const handleEnableSafenetClick = async () => {
    setError(null)
    try {
      const safeTxHash = await enableSafenet(sdk, safeAddress, chainId)

      setSafeTxHash(safeTxHash)
    } catch (error) {
      if (error instanceof Error) {
        setError(error.message)
      } else {
        setError("An unknown error occurred")
      }
    }
  }

  if (typeof safeTxHash === "string") {
    return (
      <div>
        <p>The transaction has been sent. Safe transaction hash: {safeTxHash}</p>
        <p>Please confirm and execute transaction in the Safe Wallet App and refresh the page.</p>
      </div>
    )
  }

  return (
    <div>
      <p>The app requires the Safenet to be enabled on your Safe.</p>
      <p>Click the button below to send a transaction to enable the Safenet.</p>
      <Button onClick={handleEnableSafenetClick}>Enable</Button>
      {error && <p style={{ color: "red" }}>{error}</p>}
    </div>
  )
}

export { EnableSafenet }
