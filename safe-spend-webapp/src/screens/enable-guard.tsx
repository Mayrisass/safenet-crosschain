import { Address } from "viem"
import { useState } from "react"
import { useSafeAppsSDK } from "@safe-global/safe-apps-react-sdk"
import { enableGuard } from "../lib/safe-spend"
import { Button } from "@/components/ui/button"
import { P } from "@/components/ui/typography"
import { baseSepolia } from "viem/chains"

function EnableGuard({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  const { sdk } = useSafeAppsSDK()
  const [safeTxHash, setSafeTxHash] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (chainId !== baseSepolia.id) {
    return <P>Unsupported chain</P>
  }

  const handleEnableGuardClick = async () => {
    setError(null)
    try {
      const safeTxHash = await enableGuard(sdk, safeAddress)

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
      <p>The app requires the Safe{'{'}Spend{'}'} guard to be enabled on your Safe.</p>
      <p>
        Click the button below to send a transaction to enable the guard.
      </p>
      <Button onClick={handleEnableGuardClick}>Enable</Button>
      {error && <p style={{ color: "red" }}>{error}</p>}
    </div>
  )
}

export { EnableGuard }
