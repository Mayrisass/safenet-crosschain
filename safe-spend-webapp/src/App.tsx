import { useAccount } from "wagmi"
import { useSafeAppsSDK } from "@safe-global/safe-apps-react-sdk"
import { Address } from "viem"
import { ConnectInjected } from "./components/connect-injected"
import { useWagmiAutoConnect } from "./lib/hooks/useWagmiSafeAutoConnect"
import { SafeNotConnected } from "./components/safe-not-connected"
import { Main } from "./screens/main"
import { IS_IFRAME } from "./lib/utils"

function App() {
  const { isConnected: isInjectedConnected, address, chainId } = useAccount()
  const { safe, connected: isSafeConnected } = useSafeAppsSDK()

  useWagmiAutoConnect()

  if (!isInjectedConnected || !address || !chainId) {
    return <ConnectInjected />
  }

  if (!IS_IFRAME && !isSafeConnected) {
    return <SafeNotConnected />
  }

  return (
    <div className="flex items-center justify-center h-screen">
      <Main safeAddress={safe.safeAddress as Address} chainId={chainId} />
    </div>
  )
}

export { App }
