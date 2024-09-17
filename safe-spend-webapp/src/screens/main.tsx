import { Address } from "viem"
import { baseSepolia, sepolia } from "viem/chains"
import { usePublicClient } from "wagmi"
import { useIsGuardEnabled } from "../lib/hooks/useIsGuardEnabled"
import { EnableGuard } from "./enable-guard"
import { Financials } from "./financials"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { AllowedSpenders } from "./allowed-spenders"
import { SepoliaTransfer } from "./sepolia-transfer"

function Main({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  const { isEnabled, isLoading, error } = useIsGuardEnabled(safeAddress)

  const client = usePublicClient({
    chainId: baseSepolia.id,
  })

  if (isLoading) {
    return <p>Loading...</p>
  }

  if (!client) {
    return <p>Error: Could not connect to the client.</p>
  }

  if (error) {
    return <p>Error: {error.message}</p>
  }

  if (chainId === sepolia.id) {
    return <SepoliaTransfer safeAddress={safeAddress} chainId={chainId} />
  }

  if (!isEnabled) {
    return <EnableGuard safeAddress={safeAddress} chainId={chainId} />
  }

  return (
    <Tabs defaultValue="financials">
      <TabsList>
        <TabsTrigger value="financials">Financials</TabsTrigger>
        <TabsTrigger value="spenders">Permissions</TabsTrigger>
      </TabsList>
      <TabsContent value="financials">
        <Financials safeAddress={safeAddress} chainId={chainId} />
      </TabsContent>
      <TabsContent value="spenders">
        <AllowedSpenders client={client} safeAddress={safeAddress} />
      </TabsContent>
    </Tabs>
  )
}

export { Main }
