import { z } from 'zod'
import { zc } from 'src/libs/validation/zod.custom'

export const ConfigDTOSchema = z.object({
  chains: z.object({
    sources: zc.chain().array(),
    destinations: zc.chain().array()
  }),
  guards: z.record(zc.chain(), zc.address()),
  tokens: z.record(zc.token(), z.record(zc.chain(), zc.address())),
  processors: z.record(zc.chain(), zc.address()),
  guarantees: z.string().array()
})
export type ConfigDTO = z.infer<typeof ConfigDTOSchema>
