import { z } from 'zod'

/**
 * Describe a request to initiate a settlement.
 * Note: This message is send over BullMQ/Redis to trigger the execution of a transaction.
 * @param debitId - The ID of the debit
 */
export const initSettlementRequestDTOSchema = z.object({
  debitId: z.string().uuid()
})
export type InitSettlementRequestDTO = z.infer<typeof initSettlementRequestDTOSchema>

/**
 * Describe a request to execute a settlement.
 * @param debitId - The ID of the debit
 */
export const executeSettlementRequestDTOSchema = z.object({
  debitId: z.string().uuid()
})
export type ExecuteSettlementRequestDTO = z.infer<typeof executeSettlementRequestDTOSchema>
