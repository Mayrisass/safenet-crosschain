import { zc } from '../../../libs/validation/zod.custom'
import { z } from 'zod'

export const registerSafeDTOSchema = z.object({
  safe: zc.address().describe('The Safe address'),
  chainId: zc.chain().describe('The chain ID'),
  guarantees: z.array(z.string()).optional().describe('The guarantees for the Safe')
})

export type RegisterSafeDTO = z.infer<typeof registerSafeDTOSchema>
