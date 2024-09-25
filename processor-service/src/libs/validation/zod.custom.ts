import { getAddress, isAddress, isHash, isHex, Hex, Hash } from 'viem'
import { z } from 'zod'

const zc = {
  address: () =>
    z
      .string()
      .refine(isAddress, 'Invalid Address')
      .transform((val) => getAddress(val)),
  hex: () =>
    z
      .string()
      .refine(isHex, 'Invalid Hex')
      .transform((val) => <Hex>val),
  hash: () =>
    z
      .string()
      .length(66)
      .refine(isHash, 'Invalid Hash')
      .transform((val) => <Hash>val)
}

export { zc }
