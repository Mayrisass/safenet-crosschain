import { supportedSourceChains } from '../../../libs/config/config.static'
import { zc } from '../../../libs/validation/zod.custom'
import { z } from 'zod'

export const registerSafeDTOSchema = z
  .object({
    safe: zc.address(),
    chainId: supportedSourceChains
  })
  .required()

export type RegisterSafeDTO = z.infer<typeof registerSafeDTOSchema>
