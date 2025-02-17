import { RecordKind, zc } from '@safe-global/safenet-nestjs-shared'
import { Address } from 'viem'
import { z } from 'zod'

import { SafenetTransactionEntity } from '../../persistence/entity/safenet-transaction.entity'

const debitSchema = z.object({
  status: z.enum(['PENDING', 'READY', 'INITIATED', 'CHALLENGED', 'PROVEN', 'EXECUTED', 'FAILED']),
  token: zc.address(),
  amount: zc.bigint(),
  chainId: z.number(),
  index: z.number(),
  feeBeneficiary: zc.address(),
  feeAmount: zc.bigint(),
  settlementHash: zc.hash().optional(),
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

const recordSchema = z.object({
  kind: z.nativeEnum(RecordKind),
  recorder: zc.address(),
  data: zc.hex()
})

export const transactionDetailsSchema = z.object({
  status: z.enum(['SUBMITTED', 'EXECUTED', 'FAILED']),
  fulfillmentTxHash: zc.hash().optional(),
  fulfilledAt: z.date().optional(),
  debits: z.array(debitSchema),
  spends: z.array(spendSchema),
  records: z.array(recordSchema),
  chainId: z.number(),
  safe: zc.address(),
  safeTxHash: zc.hash(),
  liquidityProvider: zc.address()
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
      index: debit.index,
      feeAmount: debit.feeAmount,
      feeBeneficiary: debit.feeBeneficiary,
      settlementHash: debit.settlementHash,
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
    records: (transaction.records ?? []).map((record) => ({
      kind: record.kind,
      recorder: record.recorder,
      data: record.data
    })),
    chainId: transaction.chainId,
    safe: transaction.safe,
    safeTxHash: transaction.safeTx.safeTxHash,
    liquidityProvider: transaction.liquidityProvider
  }
}
