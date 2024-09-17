import { useMemo } from "react"
import { Address, PublicClient } from "viem"
import { useGetLogs } from "../lib/hooks/useGetLogs"
import { RequestStatus } from "../lib/utils"
import { SAFE_SPEND_GUARD_ADDRESS, SAFE_SPEND_GUARD_EVENTS } from "@/lib/safe-spend"
import { P } from "@/components/ui/typography"
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import { nameForChainSelector } from "@/lib/chain-selectors"

type GetLogsArgs = Parameters<PublicClient["getLogs"]>[0];

function AllowedSpenders({ safeAddress, client }: { safeAddress: Address; client: PublicClient }) {
  const getLogParams = useMemo<[GetLogsArgs, GetLogsArgs]>(() => {
    return [
      {
        address: SAFE_SPEND_GUARD_ADDRESS,
        event: SAFE_SPEND_GUARD_EVENTS[0],
        args: { account: safeAddress },
        fromBlock: 13245084n,
      },
      {
        address: SAFE_SPEND_GUARD_ADDRESS,
        event: SAFE_SPEND_GUARD_EVENTS[1],
        args: { account: safeAddress },
        fromBlock: 13245084n,
      },
    ]
  }, [safeAddress])

  const { logs: spenderLogs, status: spenderStatus, error: spenderError } = useGetLogs(client, getLogParams[0])
  const { logs: paymasterLogs, status: paymasterStatus, error: paymasterError } = useGetLogs(client, getLogParams[1])

  const logs = useMemo(() => {
    const logsMap = new Map()
    for (const [index, log] of [...spenderLogs ?? [], ...paymasterLogs ?? []].entries()) {
      const args = (log as unknown as { args: unknown }).args as {
        account: Address
        chainSelector: bigint
        spender: Address
        paymaster: undefined
        allowed: boolean
      } | {
        account: Address
        chainSelector: bigint
        spender: undefined
        paymaster: Address
        allowed: boolean
      }

      const address = args.spender ?? args.paymaster;
      const kind = args.spender ? "Spender" : "Paymaster";
      const key = `${address}-${kind}`

      if (args.allowed) {
        logsMap.set(key, {
          index,
          key,
          kind,
          address,
          chain: nameForChainSelector(args.chainSelector),
        })
      } else {
        logsMap.delete(key)
      }
    }

    return [...logsMap.values()].sort((a, b) => a.index - b.index)
  }, [spenderLogs, paymasterLogs])

  if ([spenderStatus, paymasterStatus].find((status) => status === RequestStatus.Loading)) {
    return <p>Loading...</p>
  }

  if ([spenderStatus, paymasterStatus].find((status) => status === RequestStatus.Error)) {
    return <p>Error: {spenderError || paymasterError}</p>
  }

  if (logs.length === 0) {
    return <p>No allowed spenders or paymasters found. You can set one when making a deposit.</p>
  }

  return (
    <Table>
      <TableCaption>Allowed spenders and paymasters</TableCaption>
      <TableHeader>
        <TableRow>
          <TableHead>Address</TableHead>
          <TableHead>Kind</TableHead>
          <TableHead className="text-right">Chain</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {logs.map((log) => (
          <TableRow key={log.key}>
            <TableCell className="font-medium">
              <P>{log.address}</P>
            </TableCell>
            <TableCell className="font-medium">
              <P>{log.kind}</P>
            </TableCell>
            <TableCell className="text-right">
              <P>{log.chain}</P>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

export { AllowedSpenders }
