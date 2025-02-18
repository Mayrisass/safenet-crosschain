import { zc } from '@safe-global/safenet-nestjs-shared'
import { z } from 'zod'

export const TokenBalanceBreakdownDTOSchema = z.object({
  address: zc.address(),
  total: z.bigint(),
  balance: z.bigint(),
  pendingSettlements: z.bigint(),
  allowances: z.bigint()
})
export type TokenBalanceBreakdownDTO = z.infer<typeof TokenBalanceBreakdownDTOSchema>

export const TokenBalanceDTOSchema = z.object({
  total: z.bigint(),
  breakdown: z.record(z.number(), TokenBalanceBreakdownDTOSchema)
})
export type TokenBalanceDTO = z.infer<typeof TokenBalanceDTOSchema>

export const BalanceDTOSchema = z.record(z.string(), TokenBalanceDTOSchema)
export type BalanceDTO = z.infer<typeof BalanceDTOSchema>
