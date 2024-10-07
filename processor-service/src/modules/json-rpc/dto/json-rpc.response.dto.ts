import { z } from 'zod'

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
