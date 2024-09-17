import SafeAppsSDK from "@safe-global/safe-apps-sdk"
import { Address, concat, encodeFunctionData, encodePacked, Hash, Hex, isHex, parseAbi, size, toHex, zeroAddress } from "viem"
import { SAFE_ABI, SAFE_MULTI_SEND_ABI, SAFE_MULTI_SEND_ADDRESS, SAFE_PROXY_FACTORY_ABI, SAFE_PROXY_FACTORY_ADDRESS, SAFE_SINGLETON_ADDRESS, SafeTransaction } from "./safe"
import { send } from "./jsonrpc"
import { ERC20_TOKEN_ABI } from "./tokens"
import { SAFE_ERC4337_MODULE_ABI, UserOperation, estimateGasFees, safe4337Initializer } from "./erc-4337"
import { baseSepolia, sepolia } from "viem/chains"
import { getChainSelector } from "./chain-selectors"

const SAFE_SPEND_PAYMASTER_SERVICE_URL = "http://localhost:4000/rpc"

const SAFE_SPEND_PAYMASTER_ADDRESS = import.meta.env.VITE_PAYMASTER_ADDRESS as Address
const SAFE_SPEND_GUARD_ADDRESS = import.meta.env.VITE_GUARD_ADDRESS as Address

const SAFE_SPEND_GUARD_ABI = parseAbi([
  "function setSpender(uint64, address, bool) external",
  "function setPaymaster(uint64, address, bool) external",
])
const SAFE_SPEND_GUARD_EVENTS = parseAbi([
  "event SpenderUpdated(address indexed account, uint64 chainSelector, address spender, bool allowed)",
  "event PaymasterUpdated(address indexed account, uint64 chainSelector, address paymaster, bool allowed)",
])

async function enableGuard(sdk: SafeAppsSDK, safeAddress: Address): Promise<Hash> {
  const response = await sdk.txs.send({
    txs: [
      {
        to: safeAddress,
        data: encodeFunctionData({
          abi: SAFE_ABI,
          functionName: "setGuard",
          args: [SAFE_SPEND_GUARD_ADDRESS],
        }),
        value: "0",
      },
    ],
  })

  return response.safeTxHash as Hash
}

async function approveSpending(sdk: SafeAppsSDK, tokenAddress: Address, amount: bigint, spender: Address): Promise<Hash> {
  const response = await sdk.txs.send({
    txs: [
      {
        to: tokenAddress,
        data: encodeFunctionData({
          abi: ERC20_TOKEN_ABI,
          functionName: "approve",
          args: [SAFE_SPEND_GUARD_ADDRESS, amount],
        }),
        value: "0",
      },
      {
        to: SAFE_SPEND_GUARD_ADDRESS,
        data: encodeFunctionData({
          abi: SAFE_SPEND_GUARD_ABI,
          functionName: "setSpender",
          args: [getChainSelector(sepolia), spender, true],
        }),
        value: "0",
      },
      {
        to: SAFE_SPEND_GUARD_ADDRESS,
        data: encodeFunctionData({
          abi: SAFE_SPEND_GUARD_ABI,
          functionName: "setPaymaster",
          args: [getChainSelector(sepolia), SAFE_SPEND_PAYMASTER_ADDRESS, true],
        }),
        value: "0",
      },
    ],
  })

  return response.safeTxHash as Hash
}

async function cosignSafeTransaction(safeAddress: Address, transaction: SafeTransaction, chainId: number): Promise<Hex> {
  const signature = await send(
    SAFE_SPEND_PAYMASTER_SERVICE_URL,
    "paymaster_cosignSafeTransaction",
    [
      safeAddress,
      {
        to: transaction.to,
        value: toHex(transaction.value),
        data: transaction.data,
        operation: transaction.operation,
        gasToken: transaction.gasToken,
        safeTxGas: toHex(transaction.safeTxGas),
        baseGas: toHex(transaction.baseGas),
        gasPrice: toHex(transaction.gasPrice),
        refundReceiver: transaction.refundReceiver,
        nonce: toHex(transaction.nonce),
      },
      toHex(chainId),
    ],
  )
  if (!isHex(signature)) {
    throw new Error("invalid signature from paymaster")
  }
  return signature
}

interface SafeSpendOperation {
  safe: Address
  nonce: bigint
  init?: {
    owner: Address
    saltNonce?: bigint
  }
  call: {
    to: Address
    value?: bigint
    data?: Hex
  }
  spend: {
    token: Address
    amount: bigint
    fund: {
      depositor: Address
      token: Address
    }
  }
}

async function prepareUserOp(op: SafeSpendOperation, { id: chainId }: { id: number }): Promise<UserOperation> {
  const init = op.init
    ? {
      factory: SAFE_PROXY_FACTORY_ADDRESS,
      factoryData: encodeFunctionData({
        abi: SAFE_PROXY_FACTORY_ABI,
        functionName: "createProxyWithNonce",
        args: [SAFE_SINGLETON_ADDRESS, safe4337Initializer(op.init.owner), op.init.saltNonce ?? 0n],
      }),
    }
    : {}
  const gasFees = await estimateGasFees(chainId)
  const dummyUserOp = {
    sender: op.safe,
    nonce: op.nonce,
    callData: encodeFunctionData({
      abi: SAFE_ERC4337_MODULE_ABI,
      functionName: "executeUserOp",
      args: [zeroAddress, 0n, "0x", 0],
    }),
    ...init,
    callGasLimit: 0x100000n,
    verificationGasLimit: op.init ? 0x90000n : 0x20000n,
    preVerificationGas: 0x20000n,
    ...gasFees,
    paymaster: SAFE_SPEND_PAYMASTER_ADDRESS,
    signature: encodePacked(["uint48", "uint48"], [0, 0]),
  }


  const { userOp, releaseFunds } = await send(
    SAFE_SPEND_PAYMASTER_SERVICE_URL,
    "paymaster_getUserOpPaymasterAndData",
    [
      {
        ...dummyUserOp,
        nonce: toHex(dummyUserOp.nonce),
        callGasLimit: toHex(dummyUserOp.callGasLimit),
        verificationGasLimit: toHex(dummyUserOp.verificationGasLimit),
        preVerificationGas: toHex(dummyUserOp.preVerificationGas),
        maxFeePerGas: toHex(dummyUserOp.maxFeePerGas),
        maxPriorityFeePerGas: toHex(dummyUserOp.maxPriorityFeePerGas),
      },
      {
        ...op.spend,
        amount: toHex(op.spend.amount),
        fund: {
          ...op.spend.fund,
          debitor: SAFE_SPEND_GUARD_ADDRESS,
          chainSelector: toHex(getChainSelector(baseSepolia)),
        },
        chainId: toHex(chainId),
      },
    ],
  ) as {
    userOp: {
      sender: Address;
      factory?: Address;
      factoryData?: Hex;
      nonce: Hex;
      callData: Hex;
      callGasLimit: Hex;
      verificationGasLimit: Hex;
      preVerificationGas: Hex;
      maxFeePerGas: Hex;
      maxPriorityFeePerGas: Hex;
      paymaster: Address;
      paymasterVerificationGasLimit: Hex;
      paymasterPostOpGasLimit: Hex;
      paymasterData: Hex;
      signature: Hex;
    }
    releaseFunds: {
      to: Address
      value: Hex
      data: Hex
      operation: number
    }
  }

  userOp.callData = encodeFunctionData({
    abi: SAFE_ERC4337_MODULE_ABI,
    functionName: "executeUserOp",
    args: [
      SAFE_MULTI_SEND_ADDRESS,
      0n,
      encodeFunctionData({
        abi: SAFE_MULTI_SEND_ABI,
        functionName: "multiSend",
        args: [concat(
          [
            { ...releaseFunds, value: BigInt(releaseFunds.value) },
            { to: op.call.to, value: op.call.value ?? 0n, data: op.call.data ?? "0x", operation: 0}
          ].map((call) => encodePacked(
            ["uint8", "address", "uint256", "uint256", "bytes"],
            [call.operation, call.to, call.value, BigInt(size(call.data)), call.data],
          )),
        )],
      }),
      1,
    ],
  })

  return {
    ...userOp,
    nonce: BigInt(userOp.nonce),
    callGasLimit: BigInt(userOp.callGasLimit),
    verificationGasLimit: BigInt(userOp.verificationGasLimit),
    preVerificationGas: BigInt(userOp.preVerificationGas),
    maxFeePerGas: BigInt(userOp.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(userOp.maxPriorityFeePerGas),
    paymasterVerificationGasLimit: BigInt(userOp.paymasterVerificationGasLimit),
    paymasterPostOpGasLimit: BigInt(userOp.paymasterPostOpGasLimit),
  }
}

export { SAFE_SPEND_PAYMASTER_SERVICE_URL, SAFE_SPEND_GUARD_ADDRESS, SAFE_SPEND_GUARD_ABI, SAFE_SPEND_GUARD_EVENTS, enableGuard, approveSpending, cosignSafeTransaction, prepareUserOp, type SafeSpendOperation }
