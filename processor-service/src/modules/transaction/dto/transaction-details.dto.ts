import { zc } from '@safe-global/safenet-nestjs-shared'
import { SafenetTransactionEntity } from 'src/modules/persistence/entity/safenet-transaction.entity'
import { Address } from 'viem'
import { z } from 'zod'

const debitSchema = z.object({
  status: z.enum(['PENDING', 'READY', 'INITIATED', 'CHALLENGED', 'EXECUTED', 'FAILED']),
  token: zc.address(),
  amount: zc.bigint(),
  chainId: z.number(),
  feeBeneficiary: zc.address(),
  feeAmount: zc.bigint(),
  initTxHash: zc.hash().optional(),
  initAt: z.date().optional(),
  executionTxHash: zc.hash().optional(),
  executedAt: z.date().optional(),
  safe: zc.address()
})

const spendSchema = z.object({
  token: zc.address(),
  amount: zc.bigint()
})

export const transactionDetailsSchema = z.object({
  status: z.enum(['SUBMITTED', 'EXECUTED', 'FAILED']),
  fulfillmentTxHash: zc.hash().optional(),
  fulfilledAt: z.date().optional(),
  debits: z.array(debitSchema),
  spends: z.array(spendSchema),
  chainId: z.number(),
  safe: zc.address(),
  safeTxHash: zc.hash()
})

export type TransactionDetailsDTO = z.infer<typeof transactionDetailsSchema>

export const mapTransactionDetails = (
  transaction: SafenetTransactionEntity,
  tokens: Record<string, Record<number, Address>>
): TransactionDetailsDTO => {
  return {
    status: transaction.status,
    fulfilledAt: transaction.fulfilledAt,
    fulfillmentTxHash: transaction.fulfillmentTxHash,
    debits: (transaction.debits ?? []).map((debit) => ({
      amount: debit.amount,
      chainId: debit.chainId,
      feeAmount: debit.feeAmount,
      feeBeneficiary: debit.feeBeneficiary,
      safe: debit.safe,
      status: debit.status,
      token: tokens[debit.token][debit.chainId],
      executedAt: debit.executedAt,
      executionTxHash: debit.executionTxHash,
      initAt: debit.initAt,
      initTxHash: debit.initTxHash
    })),
    spends: (transaction.spends ?? []).map((spend) => ({
      token: tokens[spend.token][transaction.chainId],
      amount: spend.amount
    })),
    chainId: transaction.chainId,
    safe: transaction.safe,
    safeTxHash: transaction.safeTx.safeTxHash
  }
}
