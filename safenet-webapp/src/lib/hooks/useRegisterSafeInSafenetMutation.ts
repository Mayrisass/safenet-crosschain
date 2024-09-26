import { useMutation, useQueryClient } from "@tanstack/react-query"

import { registerSafeWithSafenet } from "../safenet"
import { Address } from "viem"

export function useRegisterSafeInSafenetMutation(safeAddress: Address, chainId: number) {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: registerSafeWithSafenet,
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: ["isSafeRegisteredWithSafenet", safeAddress, chainId],
      }),
  })
}
