import { getAddress, isAddress, isHash, isHex, Hex, Hash } from 'viem'
import { z } from 'zod'

import { CHAINS, TOKENS } from '../config/config.static'

const zc = {
  address: () =>
    z
      .string()
      .refine(isAddress, 'Invalid Address')
      .transform((val) => getAddress(val))
      .describe('A valid Ethereum address'),

  hex: () =>
    z
      .string()
      .refine(isHex, 'Invalid Hex')
      .transform((val) => <Hex>val)
      .describe('An hex string'),

  hash: () =>
    z
      .string()
      .length(66)
      .refine(isHash, 'Invalid Hash')
      .transform((val) => <Hash>val)
      .describe('A 32 bytes hash'),

  chain: () =>
    z.coerce
      .number()
      .refine((c) => Object.values(CHAINS).includes(c), 'Invalid Chain ID')
      .transform((c) => {
        const entry = Object.values(CHAINS).find((x) => x === c)
        if (!entry) throw new Error('Invalid Chain ID')
        return entry
      })
      .describe('A supported chain ID'),

  token: () => z.nativeEnum(TOKENS).describe('A supported token (symbol)'),

  bigint: () =>
    z
      .union([
        z.bigint(),
        z
          .number()
          .int()
          .transform((n) => BigInt(n)),
        z
          .string()
          .refine(
            (s) => {
              try {
                BigInt(s)
                return true
              } catch {
                return false
              }
            },
            { message: 'Invalid BigInt string' }
          )
          .transform((s) => BigInt(s))
      ])
      .transform((val) => BigInt(val))
      .describe('A BigInt')
}

export { zc }
