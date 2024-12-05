import { z } from 'zod'

import { zc } from '../../../libs/validation/zod.custom'

// BASE
export const BaseEventDTOSchema = z
  .object({
    address: zc.address().describe('The address of the safe'),
    chainId: zc.chain().describe('The chain on which the safe is deployed')
  })
  .required()

// NEW_CONFIRMATION
export const NewConfirmationEventDTOSchema = BaseEventDTOSchema.extend({
  type: z.literal('NEW_CONFIRMATION').describe('The type of the event'),
  owner: zc.address().describe('The owner who made the confirmation'),
  safeTxHash: zc.hash().describe('The Safe transaction hash')
}).required()
export type NewConfirmationEventDTO = z.infer<typeof NewConfirmationEventDTOSchema>

// PENDING_MULTISIG_TRANSACTION
export const PendingMultisigTxEventDTOSchema = BaseEventDTOSchema.extend({
  type: z.literal('PENDING_MULTISIG_TRANSACTION').describe('The type of the event'),
  safeTxHash: zc.hash().describe('The Safe transaction hash')
}).required()
export type PendingMultisigTxEventDTO = z.infer<typeof PendingMultisigTxEventDTOSchema>

// EXECUTED_MULTISIG_TRANSACTION
export const ExecutedMultisigTxEventDTOSchema = BaseEventDTOSchema.extend({
  type: z.literal('EXECUTED_MULTISIG_TRANSACTION').describe('The type of the event'),
  safeTxHash: zc.hash().describe('The Safe transaction hash'),
  failed: z.boolean().describe('Whether the transaction failed'),
  txHash: zc.hash().describe('The transaction hash')
}).required()
export type ExecutedMultisigTxEventDTO = z.infer<typeof ExecutedMultisigTxEventDTOSchema>

// DELETED_MULTISIG_TRANSACTION
export const DeletedMultisigTxEventDTOSchema = BaseEventDTOSchema.extend({
  type: z.literal('DELETED_MULTISIG_TRANSACTION').describe('The type of the event'),
  safeTxHash: zc.hash().describe('The Safe transaction hash')
}).required()
export type DeletedMultisigTxEventDTO = z.infer<typeof DeletedMultisigTxEventDTOSchema>

// ALL EVENTS
export const WebhookAllEventDTOSchema = z.union([
  NewConfirmationEventDTOSchema,
  PendingMultisigTxEventDTOSchema,
  ExecutedMultisigTxEventDTOSchema,
  DeletedMultisigTxEventDTOSchema
])
export type WebhookAllEventDTO = z.infer<typeof WebhookAllEventDTOSchema>
