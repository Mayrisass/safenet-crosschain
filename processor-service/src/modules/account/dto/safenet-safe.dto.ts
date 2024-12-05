import { z } from 'zod'

import { zc } from '../../../libs/validation/zod.custom'

export const SafenetSafeDTOSchema = z
  .object({
    safe: zc.address().describe('The Safe address'),
    chainId: zc.chain().describe('The chain ID'),
    guard: zc.address().describe('The Guard address'),
    guarantees: z.string().array().describe('The guarantees for the Safe')
  })
  .required()

export type SafenetSafeDTO = z.infer<typeof SafenetSafeDTOSchema>
