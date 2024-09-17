import { Address, concat, encodeFunctionData, encodePacked, Hash, Hex, isHash, parseAbi, slice, toHex, WalletClient, zeroAddress } from "viem"
import { SAFE_ABI } from "./safe"
import { send } from "./jsonrpc"
import { sepolia } from "viem/chains"

const SAFE_ERC4337_MODULE_ADDRESS = "0x75cf11467937ce3F2f357CE24ffc3DBF8fD5c226"
const SAFE_ERC4337_MODULE_ABI = parseAbi([
  "function executeUserOp(address, uint256, bytes, uint8) external",
])

const SAFE_MODULE_SETUP_ADDRESS = "0x2dd68b007B46fBe91B9A7c3EDa5A7a1063cB5b47"
const SAFE_MODULE_SETUP_ABI = parseAbi([
  "function enableModules(address[] modules) external",
])

const ENTRY_POINT_ADDRESS = "0x0000000071727De22E5E9d8BAf0edAc6f37da032"
const ENTRY_POINT_ABI = parseAbi([
  "function getNonce(address sender, uint192 key) view returns (uint256)",
])

function safe4337Initializer(ownerAddress: Address): Hex {
  return encodeFunctionData({
    abi: SAFE_ABI,
    functionName: "setup",
    args: [
      [ownerAddress],
      1n,
      SAFE_MODULE_SETUP_ADDRESS,
      encodeFunctionData({
        abi: SAFE_MODULE_SETUP_ABI,
        functionName: "enableModules",
        args: [[SAFE_ERC4337_MODULE_ADDRESS]],
      }),
      SAFE_ERC4337_MODULE_ADDRESS,
      zeroAddress,
      0n,
      zeroAddress,
    ],
  })
}

function bundlerUrl(chainId: number) {
  if (chainId === sepolia.id) return `https://api.pimlico.io/v2/sepolia/rpc?apikey=${import.meta.env.VITE_PIMLICO_API_KEY}`
  throw new Error(`Unsupported chain ID: ${chainId}`)
}

async function estimateGasFees(chainId: number) {
  const { fast } = await send(
    bundlerUrl(chainId),
    "pimlico_getUserOperationGasPrice",
    [],
  ) as {
    fast: {
      maxFeePerGas: string
      maxPriorityFeePerGas: string
    }
  }

  return {
    maxFeePerGas: BigInt(fast.maxFeePerGas),
    maxPriorityFeePerGas: BigInt(fast.maxPriorityFeePerGas),
  }
}

interface UserOperation {
  sender: Address
  factory?: Address
  factoryData?: Hex
  nonce: bigint
  callData: Hex
  callGasLimit: bigint,
  verificationGasLimit: bigint,
  preVerificationGas: bigint,
  maxFeePerGas: bigint
  maxPriorityFeePerGas: bigint
  paymaster?: Address;
  paymasterVerificationGasLimit?: bigint;
  paymasterPostOpGasLimit?: bigint;
  paymasterData?: Hex;
  signature: Hex;
}

async function sendUserOperation(walletClient: WalletClient, safeAddress: Address, userOp: UserOperation): Promise<Hash> {
  const [account] = await walletClient.requestAddresses()
  const chainId = await walletClient.getChainId()

  const signature = await walletClient.signTypedData({
    account,
    domain: {
      chainId,
      verifyingContract: SAFE_ERC4337_MODULE_ADDRESS,
    },
    types: {
      SafeOp: [
        { type: "address", name: "safe" },
        { type: "uint256", name: "nonce" },
        { type: "bytes", name: "initCode" },
        { type: "bytes", name: "callData" },
        { type: "uint128", name: "verificationGasLimit" },
        { type: "uint128", name: "callGasLimit" },
        { type: "uint256", name: "preVerificationGas" },
        { type: "uint128", name: "maxPriorityFeePerGas" },
        { type: "uint128", name: "maxFeePerGas" },
        { type: "bytes", name: "paymasterAndData" },
        { type: "uint48", name: "validAfter" },
        { type: "uint48", name: "validUntil" },
        { type: "address", name: "entryPoint" },
      ],
    },
    primaryType: 'SafeOp',
    message: {
      safe: safeAddress,
      nonce: userOp.nonce,
      initCode: userOp.factory
        ? encodePacked(["address", "bytes"], [userOp.factory, userOp.factoryData!])
        : "0x",
      callData: userOp.callData,
      verificationGasLimit: userOp.verificationGasLimit,
      callGasLimit: userOp.callGasLimit,
      preVerificationGas: userOp.preVerificationGas,
      maxPriorityFeePerGas: userOp.maxPriorityFeePerGas,
      maxFeePerGas: userOp.maxFeePerGas,
      paymasterAndData: userOp.paymaster
        ? encodePacked(
          ["address", "uint128", "uint128", "bytes"],
          [
            userOp.paymaster,
            userOp.paymasterVerificationGasLimit!,
            userOp.paymasterPostOpGasLimit!,
            userOp.paymasterData!,
          ],
        )
        : "0x",
      validAfter: Number(slice(userOp.signature, 0, 6)),
      validUntil: Number(slice(userOp.signature, 6, 12)),
      entryPoint: ENTRY_POINT_ADDRESS,
    }
  })

  const signedUserOp = {
    ...userOp,
    signature: concat([userOp.signature, signature]),
  }

  type PickByType<T, Value> = {
    [P in keyof T as T[P] extends Value | undefined ? P : never]: T[P]
  }
  const n = <K extends keyof PickByType<UserOperation, bigint>>(k: K) =>
    signedUserOp[k] !== undefined ? { [k]: toHex(signedUserOp[k]) } : {}

  const userOpHash = await send(
    bundlerUrl(chainId),
    "eth_sendUserOperation",
    [
      {
        ...signedUserOp,
        ...n("nonce"),
        ...n("callGasLimit"),
        ...n("verificationGasLimit"),
        ...n("preVerificationGas"),
        ...n("maxFeePerGas"),
        ...n("maxPriorityFeePerGas"),
        ...n("paymasterVerificationGasLimit"),
        ...n("paymasterPostOpGasLimit"),
      },
      ENTRY_POINT_ADDRESS,
    ],
  )

  if (typeof userOpHash !== "string" || !isHash(userOpHash)) {
    throw new Error(`Invalid user operation hash: ${userOpHash}`)
  }
  return userOpHash
}

export { SAFE_ERC4337_MODULE_ADDRESS, SAFE_ERC4337_MODULE_ABI, SAFE_MODULE_SETUP_ADDRESS, SAFE_MODULE_SETUP_ABI, ENTRY_POINT_ADDRESS, ENTRY_POINT_ABI, safe4337Initializer, estimateGasFees, sendUserOperation, type UserOperation }
