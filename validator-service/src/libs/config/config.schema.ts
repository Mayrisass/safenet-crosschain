import { zc } from '@safe-global/safenet-nestjs-shared'
import { z } from 'zod'

export const EventsListenerConfigSchema = z.object({
  cron: z.string().default('0 * * * * *'),
  maxBlocksToProcess: zc.bigint().default(1000n),
  blockConfirmations: zc.bigint().default(0n)
})
export type EventsListenerConfig = z.infer<typeof EventsListenerConfigSchema>

export const SmartContractConfigSchema = z.object({
  address: zc.address(),
  start_block: zc.bigint().default(0n)
})
export type SmartContractConfig = z.infer<typeof SmartContractConfigSchema>

export const SettlementEngineConfigSchema = SmartContractConfigSchema.extend({
  collateral: zc.bigint(),
  challenge_period: z.coerce.number(),
  proof_period: z.coerce.number()
})
export type SettlementEngineConfig = z.infer<typeof SettlementEngineConfigSchema>

export const ConfigSchema = z
  .object({
    node_env: z.enum(['development', 'production', 'test']).optional().default('development'),
    port: z.coerce.number().positive().optional().default(3000),
    log_level: z.enum(['DEBUG', 'INFO', 'WARN', 'ERROR', 'CRITICAL']).optional().default('INFO'),
    cors: z.object({
      origins: z.union([z.coerce.string(), z.coerce.string().array()]).default([])
    }),
    db: z.object({
      type: z.enum(['postgresql']).optional().default('postgresql'),
      logging: z.coerce.string().array().default([]),
      postgresql: z
        .object({
          host: z.coerce.string().optional().default('localhost'),
          port: z.coerce.number().optional().default(5432),
          username: z.coerce.string().optional().default('postgres'),
          password: z.coerce.string().optional().default('postgres'),
          database: z.coerce.string().optional().default('postgres'),
          ssl: z
            .object({
              enabled: z.boolean().optional().default(false),
              rejectUnauthorized: z.boolean().optional().default(true)
            })
            .optional()
        })
        .optional()
    }),
    redis: z
      .object({
        host: z.coerce.string().optional().default('localhost'),
        port: z.coerce.number().optional().default(6379)
      })
      .optional(),
    chains: z.coerce.number().array(),
    home_chain: z.coerce.number(),
    validator: z.object({
      private_key: zc.hex()
    }),
    entrypoints: z.record(z.coerce.number(), SmartContractConfigSchema),
    settlement_engine: z.record(z.coerce.number(), SettlementEngineConfigSchema),
    safenet_protocol_guarantees: SmartContractConfigSchema,
    rpc_endpoints: z.record(z.coerce.number(), z.string().url()),
    tokens: z.record(z.string(), z.record(z.coerce.number(), zc.address())),
    events_listener: z.record(z.coerce.number(), EventsListenerConfigSchema).optional()
  })
  .superRefine((data, ctx) => {
    // We should also validate that everything is correctly configured for a particular chain
    // E.g., if we have chains 1 and 2, it shouldn't be a case that there's no processor configured for chain 1

    const chains = new Set(data.chains.map((x) => x.toString()))
    const entrypoints = new Set(Object.keys(data.entrypoints))
    const settlementEngine = new Set(Object.keys(data.settlement_engine))

    const difference = new Set([...chains].filter((x) => !entrypoints.has(x) || !settlementEngine.has(x)))
    if (difference.size > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'There is a missing configuration for the following chains: ' + [...difference].join(', ')
      })
    }
  })
export type Config = z.infer<typeof ConfigSchema>
