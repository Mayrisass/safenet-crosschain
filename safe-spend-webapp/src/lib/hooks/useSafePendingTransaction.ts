import { useCallback, useEffect, useState } from "react"
import { Address } from "viem"
import { getPendingTransaction, SignedSafeTransaction } from "../safe"

type SafeTransactionResult = {
  isLoading: true
} | {
  isLoading: false
  transaction: SignedSafeTransaction | null
  error: undefined
} | {
  isLoading: false
  transaction: undefined
  error: Error
}

function useSafePendingTransaction(safeAddress: Address, chain: { id: number }): { data: SafeTransactionResult, refetch: () => void } {
  const [data, setData] = useState<SafeTransactionResult>({ isLoading: true })

  const fetchPendingTransaction = useCallback(async () => {
    setData({ isLoading: true })
    try {
      const transaction = await getPendingTransaction(safeAddress, chain)
      setData({ isLoading: false, transaction, error: undefined })
    } catch (error) {
      setData({ isLoading: false, transaction: undefined, error: error as Error })
    }
  }, [safeAddress, chain])

  useEffect(() => { fetchPendingTransaction() }, [fetchPendingTransaction])

  return { data, refetch: fetchPendingTransaction }
}

export { useSafePendingTransaction }
