import { getAddress, isAddress, isHash, isHex, Hex, Hash } from 'viem'
import { z } from 'zod'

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
      .describe('A BigInt'),

  allowedNumberValues: (values: number[], message: string = `Invalid value. Allowed values: ${values.join(', ')}`) =>
    z.coerce
      .number()
      .refine((val) => values.includes(val), { message })
      .describe('A value from the allowed list'),

  allowedStringValues: (values: string[], message: string = `Invalid value. Allowed values: ${values.join(', ')}`) =>
    z
      .string()
      .refine((val) => values.includes(val), { message })
      .describe('A value from the allowed list')
}

export { zc }
