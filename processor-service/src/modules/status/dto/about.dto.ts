import { zc } from '@safe-global/safenet-nestjs-shared'
import { z } from 'zod'

export const ConfigDTOSchema = z.object({
  chains: z.number().array().describe('List of supported chains'),
  guards: z.record(z.number(), zc.address()).describe('List of guards for each chain'),
  settlementEngines: z.record(z.number(), zc.address()).describe('List of settlement engines for each chain'),
  tokens: z.record(z.string(), z.record(z.number(), zc.address())).describe('List of tokens supported by the service'),
  processors: z.record(z.number(), zc.address()).describe('List of processors for each chain')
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
