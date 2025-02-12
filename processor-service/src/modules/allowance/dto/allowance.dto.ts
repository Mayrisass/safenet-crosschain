import { zc } from '@safe-global/safenet-nestjs-shared'
import { z } from 'zod'

export const AllowanceDTOSchema = z.object({
  chainId: z.number(),
  safe: zc.address(),
  token: zc.address(),
  spender: zc.address()
})
export type AllowanceDTO = z.infer<typeof AllowanceDTOSchema>

export const AllowanceWithValuesDTOSchema = AllowanceDTOSchema.extend({
  value: z.bigint()
})
export type AllowanceWithValuesDTO = z.infer<typeof AllowanceWithValuesDTOSchema>
