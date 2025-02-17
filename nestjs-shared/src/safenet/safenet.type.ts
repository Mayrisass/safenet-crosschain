import { Hash, zeroAddress } from 'viem'
import { z } from 'zod'

import { zc } from '../validation/zod.custom'

/**
 * Describe a Safe transaction
 * @param safe - The address of the safe
 * @param chainId - The chain ID
 * @param safeTxHash - The hash of the transaction
 * @param to - The address of the recipient
 * @param value - The amount of tokens to send
 * @param data - The data of the transaction
 * @param operation - The operation of the transaction
 * @param safeTxGas - The gas limit for the transaction
 * @param baseGas - The base gas for the transaction
 * @param gasPrice - The gas price for the transaction
 * @param gasToken - The token to use for the gas
 * @param refundReceiver - The address to refund the gas to
 * @param signatures - The signatures of the transaction
 * @param dataDecoded - The decoded data of the transaction
 */
export const SafeTxSchema = z.object({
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
  dataDecoded: z.any()
})
export type SafeTx = z.infer<typeof SafeTxSchema>

/**
 * Describe the token and amount to spend in order to fulfill a Safe transaction
 * @param token - The address of the token
 * @param amount - The amount of tokens to spend
 */
export const SpendSchema = z.object({
  token: z.string(),
  amount: zc.bigint()
})
export type Spend = z.infer<typeof SpendSchema>

/**
 * Describe the token and amount to debit from the Safe in order to settle a Safe transaction
 * @param chainId - The chain ID
 * @param token - The address of the token
 * @param amount - The amount of tokens to debit
 * @param feeBeneficiary - The address of the fee beneficiary
 * @param feeAmount - The amount of tokens to deduct as fee
 */
export const DebitSchema = z.object({
  chainId: z.number(),
  token: z.string(),
  amount: zc.bigint(),
  feeBeneficiary: zc.address(),
  feeAmount: zc.bigint(),
  index: z.number(),
  safe: zc.address()
})
export type Debit = z.infer<typeof DebitSchema>

export type Settlement = {
  attestationHash: Hash
  attestationTimestamp: bigint
  debitIndex: bigint
  debit: Debit & {
    safe: string
  }
  liquidityProvider: string
}

/**
 * Describe information to record as part of the safenet transaction
 * @param recorder - The address of the recorder
 * @param data - The data of the record
 */
export enum RecordKind {
  DATA = 0,
  PRE = 1,
  POST = 2
}

export const RecordSchema = z.object({
  recorder: zc.address(),
  data: zc.hex(),
  kind: z.nativeEnum(RecordKind)
})
export type Record = z.infer<typeof RecordSchema>
