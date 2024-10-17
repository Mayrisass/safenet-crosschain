import { z } from 'zod'
import { zc } from '../validation/zod.custom'

export const ConfigSchema = z.object({
  node_env: z.enum(['development', 'production', 'test']).optional().default('development'),
  port: z.coerce.number().positive().optional().default(3000),
  cors: z.object({
    origins: z.union([z.coerce.string(), z.coerce.string().array()]).default([])
  }),
  db: z.object({
    type: z.enum(['sqlite', 'postgresql']).optional().default('sqlite'),
    logging: z.coerce.string().array().default([]),
    sqlite: z
      .object({
        path: z.coerce.string().optional().default(':memory:')
      })
      .optional(),
    postgresql: z
      .object({
        host: z.coerce.string().optional().default('localhost'),
        port: z.coerce.number().optional().default(5432),
        username: z.coerce.string().optional().default('postgres'),
        password: z.coerce.string().optional().default('postgres'),
        name: z.coerce.string().optional().default('postgres')
      })
      .optional()
  }),
  chains: z.object({
    sources: zc.chain().array(),
    destinations: zc.chain().array()
  }),
  processors: z.object({
    safes: z.record(z.coerce.number(), zc.address()),
    signing_key: zc.hex()
  }),
  relayer: z.object({
    signing_key: zc.hex()
  }),
  guards: z.record(zc.chain(), zc.address()),
  rpc_endpoints: z.record(zc.chain(), z.string().url()),
  txs_services: z.record(zc.chain(), z.string().url()).optional(),
  tokens: z.record(zc.token(), z.record(zc.chain(), zc.address())),
  guarantees: z.string().array().optional()
})
export type Config = z.infer<typeof ConfigSchema>
