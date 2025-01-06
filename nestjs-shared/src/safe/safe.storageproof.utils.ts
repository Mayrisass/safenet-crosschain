import { Trie } from '@ethereumjs/trie'
import {
  Address,
  Hex,
  keccak256,
  encodeAbiParameters,
  toRlp,
  toBytes,
  toHex,
  Log,
  concat,
  decodeAbiParameters
} from 'viem'

const APPROVE_HASH = keccak256(toBytes('ApproveHash(bytes32,address)'))
const SIGN_MSG = keccak256(toBytes('SignMsg(bytes32)'))

export const slotSingleton = (): Hex => {
  const SLOT_0 = '0x0000000000000000000000000000000000000000000000000000000000000000'
  return SLOT_0
}

export const slotModule = (module: Address): Hex => {
  // modules -> mapping(address => address) internal modules;
  const SLOT_1 = '0x0000000000000000000000000000000000000000000000000000000000000001'
  return keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }], [module, SLOT_1]))
}

export const slotOwner = (owner: Address): Hex => {
  // owners -> mapping(address => address) internal owners;
  const SLOT_2 = '0x0000000000000000000000000000000000000000000000000000000000000002'
  return keccak256(encodeAbiParameters([{ type: 'address' }, { type: 'bytes32' }], [owner, SLOT_2]))
}

export const slotOwnerCount = (): Hex => {
  const SLOT_3 = '0x0000000000000000000000000000000000000000000000000000000000000003'
  return SLOT_3
}

export const slotThreshold = (): Hex => {
  const SLOT_4 = '0x0000000000000000000000000000000000000000000000000000000000000004'
  return SLOT_4
}

export const slotNonce = (): Hex => {
  const SLOT_5 = '0x0000000000000000000000000000000000000000000000000000000000000005'
  return SLOT_5
}

export const slotSeparator = (): Hex => {
  const SLOT_6 = '0x0000000000000000000000000000000000000000000000000000000000000006'
  return SLOT_6
}

export const slotGuard = (): Hex => {
  return '0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8'
}

export const slotFallback = (): Hex => {
  return '0x6c9a6c4a39284e37ed1cf53d337577d14212a4870fb976a4366c693b939918d5'
}

export const slotSignedMessage = (msgHash: Hex): Hex => {
  // signedMessages -> mapping(bytes32 => uint256) internal signedMessages;
  const SLOT_7 = '0x0000000000000000000000000000000000000000000000000000000000000007'
  return keccak256(concat([msgHash, SLOT_7]))
}

export const slotApprovedHash = (owner: Address, msgHash: Hex): Hex => {
  // approvedHashes -> mapping(address => mapping(bytes32 => uint256)) internal approvedHashes;
  const SLOT_8 = '0x0000000000000000000000000000000000000000000000000000000000000008'
  owner = encodeAbiParameters([{ type: 'address' }], [owner])
  return keccak256(concat([msgHash, keccak256(concat([owner as Hex, SLOT_8]))]))
}

export const decodeApproveHash = (log: Log) => {
  if (log.topics[0] != APPROVE_HASH) throw new Error('Invalid approve hash log')
  if (log.topics.length != 3) throw new Error('Invalid topics length')

  const [msgHash] = decodeAbiParameters([{ type: 'bytes32' }], log.topics[1])
  const [owner] = decodeAbiParameters([{ type: 'address' }], log.topics[2])

  return { owner, msgHash }
}

export const decodeSignMsg = (log: Log) => {
  if (log.topics[0] != SIGN_MSG) throw new Error('Invalid sign hash log')
  if (log.topics.length != 2) throw new Error('Invalid topics length')

  const [msgHash] = decodeAbiParameters([{ type: 'bytes32' }], log.topics[1])
  return { msgHash }
}

export const toSafeLinkedList = (entries: Address[]): [Address, Address][] => {
  const SENTINEL = '0x0000000000000000000000000000000000000001'
  return new Array(entries.length + 1)
    .fill(null)
    .map((_, index) => [
      index == 0 ? SENTINEL : entries[index - 1],
      index == entries.length ? SENTINEL : entries[index]
    ])
}

export const createAccountStorageTrie = async (_entries: [Hex, Hex | bigint | number][]) => {
  const entries = _entries.map(([key, value]) => [toBytes(key), toBytes(toRlp(toHex(BigInt(value))))])
  const trie = await Trie.create({ useKeyHashing: true })
  for (const [key, value] of entries) {
    if (value.every((v) => v == 0)) {
      // is zero value
      await trie.del(key)
    } else {
      await trie.put(key, value)
    }
  }
  return trie
}
