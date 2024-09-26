import { Address } from "viem"
import {
  useIsSafenetEnabledOnchain,
  useIsSafeRegisteredWithSafenet,
} from "../lib/hooks/useIsSafenetEnabled"
import { EnableSafenet } from "./enable-safenet"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"
import { useEffect } from "react"
import { useRegisterSafeInSafenetMutation } from "@/lib/hooks/useRegisterSafeInSafenetMutation"
import { sameHexString } from "@/lib/utils.ts"
import { SAFENET_GUARD_ADDRESS } from "@/config.ts"
import { HTTPError } from "ky"

function Main({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  const { isEnabled, isLoading: onchainLoading, error: onchainError } = useIsSafenetEnabledOnchain(safeAddress, chainId)
  const { data: serviceData, isLoading: offchainLoading, error: offchainError } = useIsSafeRegisteredWithSafenet(safeAddress, chainId)
  const { mutate: register, isPending: registrationPending, error: registrationError } = useRegisterSafeInSafenetMutation(safeAddress, chainId)

  const offchainLookupError = offchainError instanceof HTTPError && offchainError.response.status === 404 ? null : offchainError
  const registeredOffchain = !offchainLookupError && sameHexString(serviceData?.guard || '0x', SAFENET_GUARD_ADDRESS)
  const needsRegistration = isEnabled && !registeredOffchain
  const error = onchainError || offchainLookupError || registrationError

  useEffect(() => {
    if (needsRegistration) {
      register({ safe: safeAddress, chainId })
    }
  }, [needsRegistration, safeAddress, chainId, register])

  if (onchainLoading || offchainLoading || registrationPending) return <p>Loading...</p>
  if (error) return <p>Error: {error.message}</p>
  if (!isEnabled) return <EnableSafenet safeAddress={safeAddress} chainId={chainId} />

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
