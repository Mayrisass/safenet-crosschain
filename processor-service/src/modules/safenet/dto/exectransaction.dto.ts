import { zc } from '../../../libs/validation/zod.custom'
import { z } from 'zod'
import { zeroAddress } from 'viem'

export const FundsRequestedSchema = z.object({
  token: zc.token(),
  amount: zc.bigint()
})
export type FundsRequested = z.infer<typeof FundsRequestedSchema>

export const execTransactionDTOSchema = z
  .object({
    safe: zc.address(),
    srcChainId: zc.chain(),
    destChainId: zc.chain(),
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
    fundsRequested: z.union([FundsRequestedSchema, z.undefined()]).optional()
  })
  .required()

export type ExecTransactionDTO = z.infer<typeof execTransactionDTOSchema>
