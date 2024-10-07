import { z } from 'zod'

export const JSONRPCRequestSchema = z
  .object({
    id: z.coerce.number(),
    jsonrpc: z.enum(['2.0']),
    method: z.coerce.string(),
    params: z.any().array()
  })
  .required()
export type JSONRPCRequest = z.infer<typeof JSONRPCRequestSchema>

export const JSONRPCBodyDTOSchema = z.union([JSONRPCRequestSchema, JSONRPCRequestSchema.array()])
export type JSONRPCBodyDTO = z.infer<typeof JSONRPCBodyDTOSchema>
