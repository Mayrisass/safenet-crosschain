import { useEffect, useState, useCallback } from "react"
import { PublicClient, Log } from "viem"
import { RequestStatus } from "../utils"

const MAXIMUM_BLOCK_RANGE = 50000n

const bigIntCeil = (n: bigint, d: bigint): bigint => (n + d - 1n) / d

// Probably you can batch requests but I cba to do it
async function getLogsWithRespectToBlockRange(
  publicClient: PublicClient,
  getLogsParams: Parameters<PublicClient["getLogs"]>[0]
): Promise<Log[]> {
  if (typeof getLogsParams === "undefined") {
    // Making typescript happy
    throw new Error("getLogsParams is required")
  }

  const { fromBlock } = getLogsParams
  if (typeof fromBlock === "undefined") {
    throw new Error("fromBlock is required")
  }

  const currentBlock = await publicClient.getBlockNumber()
  const blockDifference = currentBlock - BigInt(fromBlock)

  if (blockDifference <= MAXIMUM_BLOCK_RANGE) {
    return publicClient.getLogs(getLogsParams)
  }

  const requestsCount = bigIntCeil(blockDifference, MAXIMUM_BLOCK_RANGE)
  const requests = Array.from(
    { length: Number(requestsCount) },
    (_, i) => BigInt(fromBlock) + BigInt(i) * MAXIMUM_BLOCK_RANGE
  )

  const logPromises = requests.map(async (fromBlock) => {
    const toBlock = fromBlock + MAXIMUM_BLOCK_RANGE
    return publicClient.getLogs({ ...getLogsParams, fromBlock, toBlock })
  })

  const logsArray = await Promise.all(logPromises)
  return logsArray.flat()
}

interface UseGetLogsResult {
  logs: Log[] | undefined
  status: RequestStatus
  error: string | undefined
  refetch: () => Promise<void>
}

function useGetLogs(
  publicClient: PublicClient,
  getLogsParams: Parameters<PublicClient["getLogs"]>[0]
): UseGetLogsResult {
  const [logs, setLogs] = useState<Log[]>()
  const [status, setStatus] = useState<RequestStatus>(RequestStatus.Idle)
  const [error, setError] = useState<string>()

  const fetchLogs = useCallback(async () => {
    try {
      setStatus(RequestStatus.Loading)
      const fetchedLogs = await getLogsWithRespectToBlockRange(publicClient, getLogsParams)
      setLogs(fetchedLogs)
      setStatus(RequestStatus.Success)
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error))
      setStatus(RequestStatus.Error)
    }
  }, [publicClient, getLogsParams])

  useEffect(() => {
    fetchLogs()
  }, [fetchLogs])

  return { logs, status, error, refetch: fetchLogs }
}

export { useGetLogs }
