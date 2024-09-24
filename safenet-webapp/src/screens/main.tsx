import { Address } from "viem"
import { useIsSafenetEnabled } from "../lib/hooks/useIsSafenetEnabled"
import { EnableSafenet } from "./enable-safenet"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"

function Main({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  const { isEnabled, isLoading, error } = useIsSafenetEnabled(safeAddress, chainId)
  console.log({ isEnabled, isLoading, error })

  if (isLoading) {
    return <p>Loading...</p>
  }

  if (error) {
    return <p>Error: {error.message}</p>
  }

  if (!isEnabled) {
    return <EnableSafenet safeAddress={safeAddress} chainId={chainId} />
  }

  return (
    <Tabs defaultValue="financials">
      <TabsList>
        <TabsTrigger value="financials">Financials</TabsTrigger>
        <TabsTrigger value="spenders">Permissions</TabsTrigger>
      </TabsList>
      <TabsContent value="financials">Financials</TabsContent>
      <TabsContent value="spenders">Spenders</TabsContent>
    </Tabs>
  )
}

export { Main }
