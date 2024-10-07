import { z } from 'zod'
import { zc } from 'src/libs/validation/zod.custom'

export const ConfigDTOSchema = z.object({
  chains: z.object({
    sources: zc.chain().array(),
    destinations: zc.chain().array()
  }),
  guards: z.record(zc.chain(), zc.address()),
  tokens: z.record(zc.token(), z.record(zc.chain(), zc.address()))
})
export type ConfigDTOSchema = z.infer<typeof ConfigDTOSchema>
