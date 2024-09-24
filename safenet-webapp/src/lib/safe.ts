import {
  Address,
  Hex,
  parseAbi,
  isAddress,
  isHex,
  concatHex,
  Hash,
  isHash,
  WalletClient,
} from "viem"
import { baseSepolia, sepolia } from "viem/chains"

const GUARD_STORAGE_SLOT = "0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8"

const SAFE_SINGLETON_ADDRESS = "0x29fcB43b46531BcA003ddC8FCB67FFE91900C762"
const SAFE_ABI = parseAbi([
  "function isModuleEnabled(address) returns (bool)",
  "function enableModule(address)",
  "function setFallbackHandler(address)",
  "function setGuard(address)",
  "function getStorageAt(uint256, uint256) view returns (bytes)",
  "function execTransaction(address, uint256, bytes, uint8, uint256, uint256, uint256, address, address payable, bytes) returns (bool)",
  "function setup(address[], uint256, address, bytes, address, address, uint256, address payable)",
  "function VERSION() view returns (string)",
])

const SAFE_PROXY_FACTORY_ADDRESS = "0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67"
const SAFE_PROXY_FACTORY_ABI = parseAbi([
  "function createProxyWithNonce(address, bytes, uint256) returns (address)",
  "function proxyCreationCode() view returns (bytes)",
])

const SAFE_MULTI_SEND_ADDRESS = "0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526"
const SAFE_MULTI_SEND_ABI = parseAbi(["function multiSend(bytes)"])

interface SafeTransaction {
  to: Address
  value: bigint
  data: Hex
  operation: 0 | 1
  safeTxGas: bigint
  baseGas: bigint
  gasPrice: bigint
  gasToken: Address
  refundReceiver: Address
  nonce: bigint
}

interface SignedSafeTransaction extends SafeTransaction {
  hash: Hash
  signatures: Hex
}

function apiUrl({ id }: { id: number }) {
  if (id === baseSepolia.id) return `https://safe-transaction-base-sepolia.safe.global`
  if (id === sepolia.id) return `https://safe-transaction-sepolia.safe.global`
  throw new Error(`Unsupported chain ID: ${id}`)
}

async function getPendingTransaction(
  safeAddress: string,
  chain: { id: number }
): Promise<SignedSafeTransaction | null> {
  const { nonce, threshold } = await fetch(`${apiUrl(chain)}/api/v1/safes/${safeAddress}/`).then(
    (response) => response.json()
  )
  const { count, results } = await fetch(
    `${apiUrl(chain)}/api/v1/safes/${safeAddress}/multisig-transactions/?nonce=${nonce}`
  ).then((response) => response.json())

  if (count === 0 || results.length !== 1) {
    return null
  }

  const [transaction] = results
  if (transaction.confirmations.length < threshold) {
    return null
  }

  const signatures = concatHex(
    (transaction.confirmations as { owner: Address; signature: Hex }[])
      .sort(({ owner: a }, { owner: b }) => a.toLowerCase().localeCompare(b.toLowerCase()))
      .map(({ signature }) => signature)
  )

  const address = (address: unknown) => {
    if (typeof address !== "string" || !isAddress(address)) {
      throw new Error(`Invalid address: ${address}`)
    }
    return address
  }
  const hash = (hash: unknown) => {
    if (typeof hash !== "string" || !isHash(hash)) {
      throw new Error(`Invalid hash: ${hash}`)
    }
    return hash
  }
  const hex = (hex: unknown) => {
    if (typeof hex !== "string" || !isHex(hex)) {
      throw new Error(`Invalid hex: ${hex}`)
    }
    return hex
  }
  const operation = (op: unknown) => {
    if (op !== 0 && op !== 1) {
      throw new Error(`Invalid operation: ${op}`)
    }
    return op
  }

  return {
    to: address(transaction.to),
    value: BigInt(transaction.value),
    data: hex(transaction.data),
    operation: operation(transaction.operation),
    gasToken: address(transaction.gasToken),
    safeTxGas: BigInt(transaction.safeTxGas),
    baseGas: BigInt(transaction.baseGas),
    gasPrice: BigInt(transaction.gasPrice),
    refundReceiver: address(transaction.refundReceiver),
    nonce: BigInt(transaction.nonce),
    hash: hash(transaction.safeTxHash),
    signatures,
  }
}

async function executeSafeTransaction(
  walletClient: WalletClient,
  safeAddress: Address,
  transaction: SignedSafeTransaction
) {
  const [account] = await walletClient.requestAddresses()
  await walletClient.writeContract({
    account,
    address: safeAddress,
    abi: SAFE_ABI,
    chain: baseSepolia,
    functionName: "execTransaction",
    args: [
      transaction.to,
      transaction.value,
      transaction.data,
      transaction.operation,
      transaction.safeTxGas,
      transaction.baseGas,
      transaction.gasPrice,
      transaction.gasToken,
      transaction.refundReceiver,
      transaction.signatures,
    ],
  })
}

export {
  SAFE_ABI,
  GUARD_STORAGE_SLOT,
  SAFE_SINGLETON_ADDRESS,
  SAFE_PROXY_FACTORY_ADDRESS,
  SAFE_PROXY_FACTORY_ABI,
  SAFE_MULTI_SEND_ADDRESS,
  SAFE_MULTI_SEND_ABI,
  type SafeTransaction,
  type SignedSafeTransaction,
  getPendingTransaction,
  executeSafeTransaction,
}
