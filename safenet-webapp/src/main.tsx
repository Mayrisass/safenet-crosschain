import React from "react"
import ReactDOM from "react-dom/client"
import { http, createConfig, WagmiProvider } from "wagmi"
import { baseSepolia, sepolia } from "wagmi/chains"
import { safe } from "wagmi/connectors"
import SafeProvider from "@safe-global/safe-apps-react-sdk"
import { reconnect } from "@wagmi/core"
import { QueryClient, QueryClientProvider } from "@tanstack/react-query"
import { App } from "./App.tsx"
import "./index.css"

const wagmiConfig = createConfig({
  chains: [baseSepolia, sepolia],
  transports: {
    [baseSepolia.id]: http("https://base-sepolia-rpc.publicnode.com"),
    [sepolia.id]: http(),
  },
  connectors: [],
})

await reconnect(wagmiConfig, { connectors: [safe()] })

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
