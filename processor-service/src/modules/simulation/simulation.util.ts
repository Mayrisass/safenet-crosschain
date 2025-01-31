import { slotApprovedHash, slotNonce, slotThreshold } from '@safe-global/safenet-nestjs-shared'
import { Address, Hex, padHex, toHex } from 'viem'

export const generateOverrides = (overrides: {
  nonce?: number
  threshold?: number
  approvedHashes?: { owner: Address; safeTxHash: Hex }[]
}): Record<string, string> => {
  const state_diff = {}

  if (overrides.nonce !== undefined) {
    state_diff[slotNonce()] = padHex(toHex(overrides.nonce))
  }

  if (overrides.threshold !== undefined) {
    state_diff[slotThreshold()] = padHex(toHex(overrides.threshold))
  }

  if (overrides.approvedHashes) {
    overrides.approvedHashes.forEach((approvedHash) => {
      const storageSlot = slotApprovedHash(approvedHash.owner, approvedHash.safeTxHash)
      state_diff[storageSlot] = padHex('0x1')
    })
  }

  return state_diff
}
