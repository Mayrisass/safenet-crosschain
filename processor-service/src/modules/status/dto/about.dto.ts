import { z } from 'zod'

import { zc } from '../../../libs/validation/zod.custom'

export const ConfigDTOSchema = z.object({
  chains: zc.chain().array().describe('List of supported chains'),
  guards: z.record(zc.chain(), zc.address()).describe('List of guards for each chain'),
  tokens: z.record(zc.token(), z.record(zc.chain(), zc.address())).describe('List of tokens supported by the service'),
  processors: z.record(zc.chain(), zc.address()).describe('List of processors for each chain'),
  guarantees: z.string().array().describe('List of guarantees supported by the service')
})
export type ConfigDTO = z.infer<typeof ConfigDTOSchema>

export const AboutDTOSchema = z
  .object({
    name: z.string().describe('The name of the service'),
    version: z.string().describe('The version of the service'),
    buildNumber: z.string().describe('The build number of the service'),
    config: ConfigDTOSchema.describe('The configuration of the service')
  })
  .required()
export type AboutDTO = z.infer<typeof AboutDTOSchema>
