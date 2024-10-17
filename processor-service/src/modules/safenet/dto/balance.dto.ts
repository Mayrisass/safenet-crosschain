import { z } from 'zod'
import { zc } from 'src/libs/validation/zod.custom'

export const TokenBalanceBreakdownDTOSchema = z.object({
  availableBalance: z.bigint(),
  balanceSrc: z.bigint(),
  balanceDst: z.bigint(),
  pendingPayment: z.bigint()
})
export type TokenBalanceBreakdownDTO = z.infer<typeof TokenBalanceBreakdownDTOSchema>

export const BalanceDTOSchema = z.record(zc.token(), z.bigint())
export type BalanceDTO = z.infer<typeof BalanceDTOSchema>
