import { Hex, Log, toHex } from 'viem'

import {
  createAccountStorageTrie,
  slotFallback,
  slotGuard,
  slotNonce,
  decodeApproveHash,
  slotOwner,
  slotOwnerCount,
  slotThreshold
} from './safe.storageproof.utils'
import { slotApprovedHash } from './safe.storageproof.utils'
import { slotSeparator } from './safe.storageproof.utils'
import { decodeSignMsg } from './safe.storageproof.utils'
import { slotModule, slotSignedMessage } from './safe.storageproof.utils'
import { toSafeLinkedList } from './safe.storageproof.utils'
import { slotSingleton } from './safe.storageproof.utils'
import { Safe } from './safe.type'

/**
 * Manually calculate a storage proof for a Safe contract.
 * Inspired from https://github.com/cristovaoth/safe-storage-hash
 * @param safe - The Safe information (owners, threshold, nonce, guard, etc.) to calculate the storage proof from.
 * @returns The storage proof.
 */
export const calculateStorageProof = async ({
  owners,
  threshold,
  nonce,
  guard,
  fallbackHandler,
  modules,
  singleton,
  separator = '0x0000000000000000000000000000000000000000000000000000000000000000',
  signMsgEvents = [],
  approveHashEvents = []
}: Safe & {
  separator?: Hex
  signMsgEvents?: Log[]
  approveHashEvents?: Log[]
}): Promise<Hex> => {
  const moduleEntries = toSafeLinkedList(modules).map(([module, value]) => [slotModule(module), value])
  const ownerEntries = toSafeLinkedList(owners).map(([owner, value]) => [slotOwner(owner), value])
  const signedMessageEntries = signMsgEvents.map(decodeSignMsg).map(({ msgHash }) => [slotSignedMessage(msgHash), 1])
  const approveHashEntries = approveHashEvents
    .map(decodeApproveHash)
    .map(({ owner, msgHash }) => [slotApprovedHash(owner, msgHash), 1])

  const entries = [
    [slotSingleton(), singleton],
    ...moduleEntries,
    ...ownerEntries,
    [slotOwnerCount(), owners.length],
    [slotThreshold(), threshold],
    [slotNonce(), nonce],
    [slotSeparator(), separator],
    ...signedMessageEntries,
    ...approveHashEntries,
    [slotGuard(), guard],
    [slotFallback(), fallbackHandler]
  ] as [Hex, Hex | bigint | number][]

  const trie = await createAccountStorageTrie(entries)

  return toHex(trie.root())
}
