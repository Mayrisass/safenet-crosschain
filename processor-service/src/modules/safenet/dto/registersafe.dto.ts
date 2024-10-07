import { zc } from '../../../libs/validation/zod.custom'
import { z } from 'zod'

export const registerSafeDTOSchema = z
  .object({
    safe: zc.address(),
    chainId: zc.chain()
  })
  .required()

export type RegisterSafeDTO = z.infer<typeof registerSafeDTOSchema>
