import { useState } from "react"
import { Address, parseUnits, Hash, formatUnits, concatHex } from "viem"
import { useBalance, useReadContract, useWalletClient } from "wagmi"
import { useSafeAppsSDK } from "@safe-global/safe-apps-react-sdk"
import { ERC20_TOKEN_ABI, getUsdcTokenByChainId } from "../lib/tokens"
import { executeSafeTransaction } from "../lib/safe"
import { SAFE_SPEND_GUARD_ADDRESS, approveSpending, cosignSafeTransaction } from "../lib/safe-spend"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { P } from "@/components/ui/typography"
import { baseSepolia, sepolia } from "viem/chains"
import { useSafePendingTransaction } from "@/lib/hooks/useSafePendingTransaction"
import { useSafe4337Address } from "@/lib/hooks/useSafe4337Address"

const tokenAddress = getUsdcTokenByChainId(baseSepolia.id)

function Approval({ safeAddress }: { safeAddress: Address; chainId: number }) {
  const { sdk } = useSafeAppsSDK()
  const [approvalAmount, setApprovalAmount] = useState("0")
  const [approvalSafeTxHash, setApprovalSafeTxHash] = useState<Hash | null>(null)
  const [error, setError] = useState<string | null>(null)
  const {
    data: balance,
    isLoading: isUsdcBalanceLoading,
    error: usdcBalanceError,
  } = useBalance({
    address: safeAddress,
    token: tokenAddress,
    chainId: baseSepolia.id,
  })
  const {
    data: allowance,
    isLoading: isUsdcAllowanceLoading,
    error: usdcAllowanceError,
  } = useReadContract({
    abi: ERC20_TOKEN_ABI,
    address: tokenAddress,
    functionName: "allowance",
    args: [safeAddress, SAFE_SPEND_GUARD_ADDRESS],
    chainId: baseSepolia.id,
  })
  const {
    data: pendingTransaction,
  } = useSafePendingTransaction(safeAddress, baseSepolia)
  const {
    data: walletClient,
    isLoading: isWalletClientLoading,
    error: walletClientError,
  } = useWalletClient()
  const {
    address: sepoliaSafeAddress,
    isLoading: isSepoliaSafeLoading,
    error: sepoliaSafeError,
  } = useSafe4337Address(0n)

  if (isUsdcBalanceLoading || isUsdcAllowanceLoading || pendingTransaction.isLoading || isWalletClientLoading || isSepoliaSafeLoading)
    return <p>Loading...</p>
  if (usdcBalanceError || usdcAllowanceError || pendingTransaction.error || walletClientError || sepoliaSafeError)
    return <p>Error: {usdcBalanceError?.message || usdcAllowanceError?.message || pendingTransaction.error?.message || walletClientError?.message || sepoliaSafeError?.message}</p>

  const handleError = (f: () => Promise<void>) => async () => {
    setError(null)
    try {
      await f()
    } catch (error) {
      if (error instanceof Error) {
        setError(error.message)
      } else {
        setError("An unknown error occurred")
      }
    }
  }

  const handleApproveClick = handleError(async () => {
    if (!sepoliaSafeAddress) {
      throw new Error("Sepolia Safe address not loaded")
    }

    const amount = parseUnits(approvalAmount, balance?.decimals || 0)
    if (amount > (balance?.value || 0n)) {
      throw new Error("Insufficient balance")
    }

    const safeTxHash = await approveSpending(sdk, tokenAddress, amount, sepoliaSafeAddress)
    setApprovalSafeTxHash(safeTxHash)
  })

  const handleExecute = handleError(async () => {
    if (!pendingTransaction.transaction) {
      throw new Error("No pending transaction")
    }

    const cosignature = await cosignSafeTransaction(safeAddress, pendingTransaction.transaction, baseSepolia.id)
    await executeSafeTransaction(walletClient!, safeAddress, {
      ...pendingTransaction.transaction,
      signatures: concatHex([pendingTransaction.transaction.signatures, cosignature]),
    })
  })

  const handleSpendOnSepoliaClick = handleError(async () => {
    if (!walletClient) {
      throw new Error("Wallet client not connected")
    }

    await walletClient.switchChain(sepolia)
  })

  return (
    <div>
      <p>Safe USDC Balance: {formatUnits(balance?.value || BigInt(0), balance?.decimals || 0)}</p>
      <p>Approved for X-Chain Spending: {formatUnits(allowance || BigInt(0), balance?.decimals || 0)}</p>
      {pendingTransaction.transaction !== null && (
        <div>
          <P>Pending Transaction</P>
          <P>There is a pending transaction that needs to be co-signed.</P>
          <Button type="submit" onClick={handleExecute}>
            Co-Sign & Execute
          </Button>
        </div>
      )}
      <div>
        <p>Approve for X-Chain Spending</p>
        {sepoliaSafeAddress && (
          <p>Spender Safe:<code>&nbsp;sep:{sepoliaSafeAddress}</code></p>
        )}
        {!approvalSafeTxHash ? (
          <div className="flex w-full max-w-sm items-center space-x-2">
            <Input
              type="number"
              placeholder="Amount"
              value={approvalAmount}
              min="0"
              onChange={(e) => setApprovalAmount(e.target.value)}
            />
            <Button type="submit" onClick={handleApproveClick}>
              Approve
            </Button>
          </div>
        ) : (
          <P>
            Deposit Transaction Hash: {approvalSafeTxHash}.<br />
            Please confirm and execute the deposit transaction in the Safe Wallet App and refresh
            this page.
          </P>
        )}
      </div>
      {typeof allowance !== "undefined" && allowance > 0n && (
        <>
          <hr style={{ margin: "1rem 0" }} />
          <P>Funds are available for x-chain spending!</P>
          <Button type="submit" onClick={handleSpendOnSepoliaClick}>
            Spend on Sepolia
          </Button>
        </>
      )}
      {error && <p style={{ color: "red" }}>{error}</p>}
    </div>
  )
}

function Financials({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  if (chainId === baseSepolia.id) {
    return <Approval safeAddress={safeAddress} chainId={chainId} />
  }

  return <P>Unsupported chain</P>
}

export { Financials }
