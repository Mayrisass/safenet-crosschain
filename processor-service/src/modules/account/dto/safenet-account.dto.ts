import { zc } from '@safe-global/safenet-nestjs-shared'
import { z } from 'zod'

export const SafenetAccountDTOSchema = z
  .object({
    handle: zc.address().describe('The account handle'),
    guarantees: z.array(
      z
        .object({
          guarantee: zc.address().describe('The guarantee address'),
          inactiveAfter: z.date().describe('The timestamp after which the guarantee is inactive'),
          activeAfter: z.date().describe('The timestamp after which the guarantee is active')
        })
        .describe('The Guarantees linked to the account')
    ),
    safes: z.array(
      z
        .object({
          chainId: z.number().describe('The chain ID'),
          address: zc.address().describe('The Safe address'),
          guard: zc.address().describe('The Guard address')
        })
        .describe('The Safes linked to the account')
    )
  })
  .required()

export type SafenetAccountDTO = z.infer<typeof SafenetAccountDTOSchema>
