import { z } from 'zod'

import { zc } from '../../../libs/validation/zod.custom'

const StatusSchema = z.union([z.literal('UP'), z.literal('DOWN'), z.literal('DEGRADED')])
export const ConnectionStatusSchema = z.object({
  status: StatusSchema.describe('The status of the connection'),
  error: z.string().optional().describe('The error message if the connection is down')
})
export type ConnectionStatus = z.infer<typeof ConnectionStatusSchema>

export const HealthDTOSchema = z
  .object({
    status: StatusSchema.describe('The health status of the service'),
    connections: z.object({
      database: ConnectionStatusSchema.describe('The status of the database connection'),
      rpc: z.record(zc.chain(), ConnectionStatusSchema).describe('The status of the RPC connections')
    })
  })
  .required()
export type HealthDTO = z.infer<typeof HealthDTOSchema>
