import { z } from 'zod'

import { zc } from '../../../libs/validation/zod.custom'

export const TokenBalanceBreakdownDTOSchema = z.object({
  availableBalance: z.bigint(),
  breakdown: z.record(zc.chain(), z.bigint()),
  pendingPayment: z.bigint()
})
export type TokenBalanceBreakdownDTO = z.infer<typeof TokenBalanceBreakdownDTOSchema>

export const BalanceDTOSchema = z.record(zc.token(), z.bigint())
export type BalanceDTO = z.infer<typeof BalanceDTOSchema>
