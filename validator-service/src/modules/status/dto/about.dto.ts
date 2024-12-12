import { z } from 'zod'

export const ConfigDTOSchema = z.object({
  chains: z.number().array().describe('List of supported chains')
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
