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

/**
 * Describe a request to deploy a Safenet account.
 *
 * Currently we only offer limited options here as most parameters are set by the processor API.
 *
 * @param owners List of owners
 * @param threshold threshold of the Safe
 * @param saltNonce Salt nonce to use in deployment
 */
export const DeploySafenetAccountRequestSchema = z.object({
  account: z.object({
    owners: z.array(zc.address()),
    threshold: z.number().positive()
  }),
  saltNonce: z.string()
})
export type DeploySafenetAccountRequestDTO = z.infer<typeof DeploySafenetAccountRequestSchema>

export type ExecDeploySafenetAccountDTO = z.infer<typeof ExecDeploySafenetAccountSchema>
export const ExecDeploySafenetAccountSchema = z.object({
  chainId: z.number(),
  safeAccountConfig: z.object({
    owners: z.array(z.string()),
    threshold: z.number(),
    to: z.string().optional(),
    data: z.string().optional(),
    fallbackHandler: z.string().optional(),
    paymentToken: z.string().optional(),
    payment: z.number().optional(),
    paymentReceiver: z.string().optional()
  }),
  saltNonce: z.string()
})

export const DeploySafenetAccountResponseSchema = z.object({
  safeAddress: zc.address(),
  safeAccountConfig: z.object({
    owners: z.array(z.string()),
    threshold: z.number(),
    to: z.string().optional(),
    data: z.string().optional(),
    fallbackHandler: z.string().optional(),
    paymentToken: z.string().optional(),
    payment: z.number().optional(),
    paymentReceiver: z.string().optional()
  }),
  saltNonce: z.string(),
  masterCopy: zc.address(),
  factoryAddress: zc.address(),
  safeVersion: z.enum(['1.4.1', '1.3.0'])
})

export type DeploySafenetAccountResponseDTO = z.infer<typeof DeploySafenetAccountResponseSchema>
