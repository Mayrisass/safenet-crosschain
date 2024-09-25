import { zc } from '../../../libs/validation/zod.custom'
import { zeroAddress } from 'viem'
import { z } from 'zod'
import {
  supportedDestinationChains,
  supportedSourceChains,
  supportedTokenSchema
} from '../../../libs/config/config.static'

export const execTransactionDTOSchema = z
  .object({
    safe: zc.address(),
    srcChainId: supportedSourceChains,
    destChainId: supportedDestinationChains,
    safeTxHash: zc.hash(),
    to: zc.address(),
    value: z.coerce.bigint().optional().default(0n),
    data: zc.hex().optional().default('0x'),
    operation: z.enum(['0', '1']).optional().default('0'),
    safeTxGas: z.coerce.bigint().optional().default(0n),
    baseGas: z.coerce.bigint().optional().default(0n),
    gasPrice: z.coerce.bigint().optional().default(0n),
    gasToken: zc.address().optional().default(zeroAddress),
    refundReceiver: zc.address().optional().default(zeroAddress),
    signatures: zc.hex(),
    fundsReqToken: supportedTokenSchema,
    fundsReqAmount: z.coerce.bigint()
  })
  .required()

export type ExecTransactionDTO = z.infer<typeof execTransactionDTOSchema>
