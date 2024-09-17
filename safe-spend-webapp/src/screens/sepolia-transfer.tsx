import { useMemo, useState } from "react"
import { Address, parseUnits, Hash, formatUnits, isAddress, encodeFunctionData, zeroAddress } from "viem"
import { useAccount, useBalance, useReadContract, useWalletClient } from "wagmi"
import { ERC20_TOKEN_ABI, getUsdcTokenByChainId } from "../lib/tokens"
import { sendUserOperation } from "../lib/erc-4337"
import { prepareUserOp, SAFE_SPEND_GUARD_ADDRESS } from "../lib/safe-spend"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { P } from "@/components/ui/typography"
import { baseSepolia, sepolia } from "viem/chains"
import { useSafe4337Address } from "@/lib/hooks/useSafe4337Address"
import { use4337Nonce } from "@/lib/hooks/use4337Nonce"

const tokenAddress = getUsdcTokenByChainId(sepolia.id)

function Transfer({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  const [transferTo, setTransferTo] = useState("")
  const [transferAmount, setTransferAmount] = useState("0")
  const [transferUserOpHash, setTransferUserOpHash] = useState<Hash | null>(null)
  const [error, setError] = useState<string | null>(null)
  const {
    data: balance,
    isLoading: isUsdcBalanceLoading,
    error: usdcBalanceError,
  } = useBalance({
    address: safeAddress,
    token: getUsdcTokenByChainId(baseSepolia.id),
    chainId: baseSepolia.id,
  })
  const {
    data: allowance,
    isLoading: isUsdcAllowanceLoading,
    error: usdcAllowanceError,
  } = useReadContract({
    abi: ERC20_TOKEN_ABI,
    address: getUsdcTokenByChainId(baseSepolia.id),
    functionName: "allowance",
    args: [safeAddress, SAFE_SPEND_GUARD_ADDRESS],
    chainId: baseSepolia.id,
  })
  const {
    data: walletClient,
    isLoading: isWalletClientLoading,
    error: walletClientError,
  } = useWalletClient()
  const { address: ownerAddress } = useAccount()
  const {
    address: sepoliaSafeAddress,
    isDeployed: isSepoliaSafeDeployed,
    isLoading: isSepoliaSafeLoading,
    error: sepoliaSafeError,
  } = useSafe4337Address(0n)
  const { nonce, isLoading: isNonceLoading, error: nonceError } = use4337Nonce(sepoliaSafeAddress ?? zeroAddress)

  const availableSpending = useMemo(() => {
    const balanceValue = balance?.value ?? 0n
    const allowanceValue = allowance ?? 0n
    return balanceValue > allowanceValue ? allowanceValue : balanceValue
  }, [balance, allowance])

  if (chainId !== sepolia.id) {
    return <P>Unsupported chain</P>
  }

  if (isUsdcBalanceLoading || isUsdcAllowanceLoading || isWalletClientLoading || isSepoliaSafeLoading || isNonceLoading)
    return <p>Loading...</p>
  if (usdcBalanceError || usdcAllowanceError || walletClientError || sepoliaSafeError)
    return <p>Error: {usdcBalanceError?.message || usdcAllowanceError?.message || walletClientError?.message || sepoliaSafeError?.message || nonceError?.message}</p>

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

  const handleManageBalanceClick = handleError(async () => {
    if (!walletClient) {
      throw new Error("Wallet client not connected")
    }

    await walletClient.switchChain(baseSepolia)
  })

  const handleTransferClick = handleError(async () => {
    if (!walletClient || !ownerAddress) {
      throw new Error("Wallet client not connected")
    }
    if (!sepoliaSafeAddress) {
      throw new Error("Sepolia Safe address not loaded")
    }

    if (!isAddress(transferTo)) {
      throw new Error("Sepolia transfer address invalid")
    }

    const amount = parseUnits(transferAmount, balance?.decimals || 0)
    if (amount > (balance?.value || 0n)) {
      throw new Error("Insufficient balance")
    }
    if (amount > (allowance || 0n)) {
      throw new Error("Insufficient allowance")
    }

    const userOp = await prepareUserOp({
      safe: sepoliaSafeAddress,
      nonce,
      init: isSepoliaSafeDeployed
        ? undefined
        : { owner: ownerAddress },
      call: {
        to: tokenAddress,
        data: encodeFunctionData({
          abi: ERC20_TOKEN_ABI,
          functionName: "transfer",
          args: [transferTo, amount],
        }),
      },
      spend: {
        token: tokenAddress,
        amount,
        fund: {
          depositor: safeAddress,
          token: getUsdcTokenByChainId(baseSepolia.id),
        }
      }
    }, sepolia)
    const userOpHash = await sendUserOperation(walletClient, sepoliaSafeAddress, userOp)
    setTransferUserOpHash(userOpHash)
  })

  return (
    <div>
      <div>
        <p>Available for Spending: {formatUnits(availableSpending, balance?.decimals || 0)}</p>
        <Button type="submit" onClick={handleManageBalanceClick}>
          Manage Balance
        </Button>
      </div>

      <hr style={{ margin: "1rem 0" }} />
      <P>Transfer Funds.</P>
      <div className="flex w-full max-w-sm items-center space-x-2">
        <Input
          type="text"
          placeholder="Transfer To"
          value={transferTo}
          onChange={(e) => setTransferTo(e.target.value)}
        />
        <Input
          type="number"
          placeholder="Amount"
          value={transferAmount}
          min="0"
          onChange={(e) => setTransferAmount(e.target.value)}
        />
        <Button type="submit" onClick={handleTransferClick}>
          Transfer
        </Button>
      </div>
      {transferUserOpHash !== null && (
        <div>
          <P>
            Submitted user operation for execution: <a href={`https://jiffyscan.xyz/userOpHash/${transferUserOpHash}?network=sepolia`} target="_blank" rel="noopener noreferrer">{transferUserOpHash}</a>.
          </P>
        </div>
      )}

      {error && <p style={{ color: "red" }}>{error}</p>}
    </div>
  )
}

function SepoliaTransfer({ safeAddress, chainId }: { safeAddress: Address; chainId: number }) {
  if (chainId === sepolia.id) {
    return <Transfer safeAddress={safeAddress} chainId={chainId} />
  }

  return <P>Unsupported chain</P>
}

export { SepoliaTransfer }
