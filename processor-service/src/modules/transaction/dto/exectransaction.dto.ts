import { zc, SafeTxSchema, SpendSchema, DebitSchema, RecordSchema } from '@safe-global/safenet-nestjs-shared'
import { z } from 'zod'

/**
 * Describe a request to execute a transaction.
 * Note: This message is send over BullMQ/Redis to trigger the execution of a transaction.
 * @param safe - The address of the safe
 * @param chainId - The chain ID
 * @param safeTxHash - The hash of the transaction
 */
export const execTransactionRequestDTOSchema = z.object({
  safe: zc.address(),
  chainId: z.number(),
  safeTxHash: zc.hash()
})
export type ExecTransactionRequestDTO = z.infer<typeof execTransactionRequestDTOSchema>

/**
 * Describe a Safenet transaction
 * @param safe - The address of the safe
 * @param chainId - The chain ID
 * @param liquidityProvider - The address of the liquidity provider
 * @param safeTx - The Safe transaction
 * @param spends - The spends of the transaction
 * @param debits - The debits of the transaction
 * @param records - The records of the transaction
 * @param status - The status of the transaction
 */
export const execTransactionDTOSchema = z
  .object({
    safe: zc.address(),
    chainId: z.number(),
    liquidityProvider: zc.address(),
    safeTx: SafeTxSchema,
    spends: z.array(SpendSchema),
    debits: z.array(DebitSchema),
    records: z.array(RecordSchema),
    status: z.union([z.undefined(), z.enum(['SUBMITTED', 'EXECUTED', 'FAILED'])]),
    fulfillmentTxHash: z.union([z.undefined(), zc.hash()])
  })
  .required()
export type ExecTransactionDTO = z.infer<typeof execTransactionDTOSchema>
