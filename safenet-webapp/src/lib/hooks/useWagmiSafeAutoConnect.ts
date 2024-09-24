import { useEffect } from "react"
import { useAccount, useConnect } from "wagmi"
import { injected } from "wagmi/connectors"

// This hook will auto connect to the injected connector if the user is not connected
// For the first time. The future reconnections are handled by the `reconnect` function
// in `main.tsx`
function useWagmiAutoConnect() {
  const { isConnected } = useAccount()
  const { connect } = useConnect()

  useEffect(() => {
    if (isConnected) return

    connect({ connector: injected() })
  }, [connect, isConnected])
}

export { useWagmiAutoConnect }
