import { z } from 'zod'

import { zc } from '../validation/zod.custom'

export const EventsListenerConfigSchema = z.object({
  cron: z.string().default('0 * * * * *'),
  maxBlocksToProcess: zc.bigint().default(1000n),
  blockConfirmations: zc.bigint().default(0n)
})
export type EventsListenerConfig = z.infer<typeof EventsListenerConfigSchema>

export const ConfigSchema = z.object({
  node_env: z.enum(['development', 'production', 'test']).optional().default('development'),
  port: z.coerce.number().positive().optional().default(3000),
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
        database: z.coerce.string().optional().default('postgres')
      })
      .optional()
  }),
  redis: z
    .object({
      host: z.coerce.string().optional().default('localhost'),
      port: z.coerce.number().optional().default(6379)
    })
    .optional(),
  url: z.string().url(),
  basic_auth: z
    .object({
      enabled: z.boolean().default(false),
      username: z.string().default(''),
      password: z.string().default('')
    })
    .optional(),
  chains: zc.chain().array(),
  short_names: z.record(zc.chain(), z.string()),
  processors: z.object({
    safes: z.record(zc.chain(), zc.address()),
    signing_key: zc.hex()
  }),
  relayer: z.object({
    signing_key: zc.hex()
  }),
  guards: z.record(zc.chain(), zc.address()),
  rpc_endpoints: z.record(zc.chain(), z.string().url()),
  txs_services: z.record(zc.chain(), z.string().url()).optional(),
  tokens: z.record(zc.token(), z.record(zc.chain(), zc.address())),
  guarantees: z.string().array().optional(),
  events_listener: z.record(zc.chain(), EventsListenerConfigSchema).optional()
})
export type Config = z.infer<typeof ConfigSchema>
