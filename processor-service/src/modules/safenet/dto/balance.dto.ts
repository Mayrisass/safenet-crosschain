import { z } from 'zod'
import { supportedTokenSchema } from '../../../libs/config/config.static'

export const BalanceDTOSchema = z.record(supportedTokenSchema, z.bigint())
export type BalanceDTO = z.infer<typeof BalanceDTOSchema>
