import { z } from 'zod'

const StatusSchema = z.union([z.literal('UP'), z.literal('DOWN'), z.literal('DEGRADED')])
export const ConnectionStatusSchema = z.object({
  status: StatusSchema.describe('The status of the connection'),
  error: z.string().optional().describe('The error message if the connection is down'),
  info: z.any().optional().describe('Additional information about the connection')
})
export type ConnectionStatus = z.infer<typeof ConnectionStatusSchema>

export const HealthDTOSchema = z
  .object({
    status: StatusSchema.describe('The health status of the service'),
    connections: z.object({
      database: ConnectionStatusSchema.describe('The status of the database connection'),
      rpc: z.record(z.number(), ConnectionStatusSchema).describe('The status of the RPC connections'),
      eventsListeners: z.array(ConnectionStatusSchema).describe('The status of the events listeners')
    })
  })
  .required()
export type HealthDTO = z.infer<typeof HealthDTOSchema>
