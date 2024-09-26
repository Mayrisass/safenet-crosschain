import SafeAppsSDK, { BaseTransaction } from "@safe-global/safe-apps-sdk"
import ky from "ky"
import { Address, encodeFunctionData, Hash } from "viem"
import { SAFE_ABI } from "./safe"
import {
  SAFENET_API_URL,
  SAFENET_GUARD_ADDRESS,
  SAFENET_PROCESSOR_ADDRESSES,
  SAFE_ALLOWANCE_MODULE_ADDRESS,
} from "../config"
import { ERC20_TOKEN_ABI, getUsdcTokenByChainId } from "./tokens"
import { MAX_UINT256 } from "./utils"

type EnableSafenetOptions = {
  skipGuardSetup?: boolean
  skipModuleEnablement?: boolean
  skipAllowanceSetup?: boolean
}

async function enableSafenet(
  sdk: SafeAppsSDK,
  safeAddress: Address,
  chainId: number,
  options: EnableSafenetOptions = {}
): Promise<Hash> {
  const {
    skipGuardSetup = false,
    skipModuleEnablement = false,
    skipAllowanceSetup = false,
  } = options

  if (skipGuardSetup && skipModuleEnablement) {
    throw new Error("Cannot skip both guard setup and module enablement")
  }

  const txs: BaseTransaction[] = []

  if (!skipGuardSetup) {
    txs.push({
      to: safeAddress,
      data: encodeFunctionData({
        abi: SAFE_ABI,
        functionName: "setGuard",
        args: [SAFENET_GUARD_ADDRESS],
      }),
      value: "0",
    })
  }

  if (!skipModuleEnablement) {
    txs.push({
      to: safeAddress,
      data: encodeFunctionData({
        abi: SAFE_ABI,
        functionName: "enableModule",
        args: [SAFE_ALLOWANCE_MODULE_ADDRESS],
      }),
      value: "0",
    })
  }

  if (!skipAllowanceSetup) {
    txs.push({
      to: getUsdcTokenByChainId(chainId),
      data: encodeFunctionData({
        abi: ERC20_TOKEN_ABI,
        functionName: "approve",
        args: [SAFENET_PROCESSOR_ADDRESSES[chainId], MAX_UINT256],
      }),
      value: "0",
    })
  }

  try {
    const response = await sdk.txs.send({ txs })
    return response.safeTxHash as Hash
  } catch (error) {
    console.error("Error sending transaction:", error)
    throw new Error("Failed to send transaction")
  }
}

type SafenetSafeEntity = {
  safe: Address
  chainId: number
  guard: Address
}

async function fetchSafeOffchainSafenetStatus(
  safeAddress: Address,
  chainId: number
): Promise<SafenetSafeEntity> {
    const status = await ky
      .get<SafenetSafeEntity>(`${SAFENET_API_URL}/safenet/safes/${chainId}/${safeAddress}`)
      .json()

    return status
}

async function registerSafeWithSafenet(body: { safe: Address; chainId: number }): Promise<SafenetSafeEntity> {
  const response = await ky
    .post<SafenetSafeEntity>(`${SAFENET_API_URL}/safenet/register`, {
      json: body,
    })
    .json()

  return response
}

export { enableSafenet, fetchSafeOffchainSafenetStatus, registerSafeWithSafenet }
