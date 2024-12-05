import { zeroAddress } from 'viem'
import { z } from 'zod'

import { zc } from '../../../libs/validation/zod.custom'

export const FundsRequestedSchema = z.object({
  token: zc.token(),
  amount: zc.bigint()
})
export type FundsRequested = z.infer<typeof FundsRequestedSchema>

// Using a schema for funds source to allow for future extensibility
// (e.g., sourcing a different token)
export const FundsSourceSchema = z.object({
  chainId: zc.chain(),
  amount: zc.bigint()
})
export type FundsSource = z.infer<typeof FundsSourceSchema>

export const execTransactionDTOSchema = z
  .object({
    safe: zc.address(),
    chainId: zc.chain(),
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
  chainId: zc.chain(),
  safeTxHash: zc.hash()
})
export type ExecTransactionRequestDTO = z.infer<typeof execTransactionRequestDTOSchema>
