import { z } from 'zod'
import { zc } from 'src/libs/validation/zod.custom'

export const BalanceDTOSchema = z.record(zc.token(), z.bigint())
export type BalanceDTO = z.infer<typeof BalanceDTOSchema>
