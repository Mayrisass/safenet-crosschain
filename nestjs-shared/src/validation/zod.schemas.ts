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

export const JSONRPCResponseSchema = z
  .object({
    id: z.coerce.number(),
    jsonrpc: z.enum(['2.0']),
    result: z.any()
  })
  .required()
export type JSONRPCResponse = z.infer<typeof JSONRPCResponseSchema>

export const JSONRPCResponseDTOSchema = z.union([JSONRPCResponseSchema, JSONRPCResponseSchema.array()])
export type JSONRPCResponseDTO = z.infer<typeof JSONRPCResponseDTOSchema>
