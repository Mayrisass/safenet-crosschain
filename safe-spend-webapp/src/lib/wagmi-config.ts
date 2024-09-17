import { http, createConfig } from "wagmi"
import { baseSepolia, sepolia } from "wagmi/chains"
import { injected } from "wagmi/connectors"

const wagmiConfig = createConfig({
  chains: [baseSepolia, sepolia],
  transports: {
    [baseSepolia.id]: http("https://base-sepolia-rpc.publicnode.com"),
    [sepolia.id]: http(),
  },
  connectors: [injected()],
})

export { wagmiConfig }
