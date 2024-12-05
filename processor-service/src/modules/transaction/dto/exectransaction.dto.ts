import { zc } from '@safe-global/safenet-nestjs-shared'
import { zeroAddress } from 'viem'
import { z } from 'zod'

export const FundsRequestedSchema = z.object({
  token: z.string(),
  amount: zc.bigint()
})
export type FundsRequested = z.infer<typeof FundsRequestedSchema>

// Using a schema for funds source to allow for future extensibility
// (e.g., sourcing a different token)
export const FundsSourceSchema = z.object({
  chainId: z.number(),
  amount: zc.bigint()
})
export type FundsSource = z.infer<typeof FundsSourceSchema>

export const execTransactionDTOSchema = z
  .object({
    safe: zc.address(),
    chainId: z.number(),
    safeTxHash: zc.hash(),
    to: zc.address(),
    value: zc.bigint().optional().default(0n),
    data: zc.hex().optional().default('0x'),
    operation: z.enum(['0', '1']).optional().default('0'),
    safeTxGas: zc.bigint().optional().default(0n),
    baseGas: zc.bigint().optional().default(0n),
    gasPrice: zc.bigint().optional().default(0n),
    gasToken: zc.address().optional().default(zeroAddress),
    refundReceiver: zc.address().optional().default(zeroAddress),
    signatures: zc.hex(),
    dataDecoded: z.any(),
    fundsRequested: z.union([FundsRequestedSchema, z.undefined()]).optional(),
    fundsSources: z.array(FundsSourceSchema).optional()
  })
  .required()

export type ExecTransactionDTO = z.infer<typeof execTransactionDTOSchema>

export const execTransactionRequestDTOSchema = z.object({
  safe: zc.address(),
  chainId: z.number(),
  safeTxHash: zc.hash()
})
export type ExecTransactionRequestDTO = z.infer<typeof execTransactionRequestDTOSchema>
