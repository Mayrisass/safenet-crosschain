import { zc } from 'src/libs/validation/zod.custom'
import { z } from 'zod'

export const SafenetSafeDTOSchema = z
  .object({
    safe: zc.address(),
    chainId: zc.chain(),
    guard: zc.address(),
    guarantees: z.string().array()
  })
  .required()

export type SafenetSafeDTO = z.infer<typeof SafenetSafeDTOSchema>
