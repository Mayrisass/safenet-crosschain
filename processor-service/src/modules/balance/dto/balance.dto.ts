import { z } from 'zod'

export const TokenBalanceBreakdownDTOSchema = z.object({
  availableBalance: z.bigint(),
  breakdown: z.record(z.number(), z.bigint()),
  pendingPayment: z.bigint()
})
export type TokenBalanceBreakdownDTO = z.infer<typeof TokenBalanceBreakdownDTOSchema>

export const BalanceDTOSchema = z.record(z.string(), z.bigint())
export type BalanceDTO = z.infer<typeof BalanceDTOSchema>
