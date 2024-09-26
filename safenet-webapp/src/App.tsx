import { useSafeAppsSDK } from "@safe-global/safe-apps-react-sdk"
import { Address } from "viem"
import { SafeNotConnected } from "./components/safe-not-connected"
import { Main } from "./screens/main"
import { IS_IFRAME } from "./lib/utils"

function App() {
  const { safe, connected: isSafeConnected } = useSafeAppsSDK()

  if (!safe.safeAddress) {
    return <p>Loading...</p>
  }

  if (!IS_IFRAME && !isSafeConnected) {
    return <SafeNotConnected />
  }

  return (
    <div className="flex items-center justify-center h-screen">
      <Main safeAddress={safe.safeAddress as Address} chainId={safe.chainId} />
    </div>
  )
}

export { App }
