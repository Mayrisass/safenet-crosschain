import React from "react"
import ReactDOM from "react-dom/client"
import { WagmiProvider } from "wagmi"
import { injected, safe } from "wagmi/connectors"
import SafeProvider from "@safe-global/safe-apps-react-sdk"
import { reconnect } from "@wagmi/core"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { wagmiConfig } from "./lib/wagmi-config"
import { App } from "./App.tsx"
import "./index.css"

await reconnect(wagmiConfig, { connectors: [safe(), injected()] })

const rootElement = document.getElementById("root")
if (!rootElement) throw new Error("rootElement not found")

const queryClient = new QueryClient()

ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <SafeProvider>
          <App />
        </SafeProvider>
      </QueryClientProvider>
    </WagmiProvider>
  </React.StrictMode>
)
