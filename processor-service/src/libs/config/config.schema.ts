import { z } from 'zod'
import { zc } from '../validation/zod.custom'

export const ConfigSchema = z.object({
  // COMMON
  NODE_ENV: z.enum(['development', 'production', 'test']).optional().default('development'),
  PORT: z.coerce.number().optional().default(3000),
  CORS_ORIGIN: z.coerce.string().transform((val) => val.split(',')),

  // DB
  DB_TYPE: z.enum(['sqlite', 'postgresql']).optional().default('sqlite'),
  DB_PATH: z.coerce.string().optional().default(':memory:'),
  DB_HOST: z.coerce.string().optional().default('localhost'),
  DB_PORT: z.coerce.number().optional().default(5432),
  DB_USERNAME: z.coerce.string().optional().default('postgres'),
  DB_PASSWORD: z.coerce.string().optional().default('postgres'),
  DB_NAME: z.coerce.string().optional().default('postgres'),
  DB_LOGGING: z.coerce.string().transform((val) => val.split(',')),

  // PROCESSOR
  PROCESSOR_ADDRESS_SEPOLIA: zc.address(),
  PROCESSOR_ADDRESS_BASE_SEPOLIA: zc.address(),
  PROCESSOR_ADDRESS_OP_SEPOLIA: zc.address(),
  PROCESSOR_SIGNING_PRIVATE_KEY: zc.hex(),

  // RELAYER
  RELAYER_PRIVATE_KEY: zc.hex(),

  // GUARD
  GUARD_ADDRESS_SEPOLIA: zc.address()
})
export type Config = z.infer<typeof ConfigSchema>
