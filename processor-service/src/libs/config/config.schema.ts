import { z } from 'zod'

export const ConfigSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'])
    .optional()
    .default('development'),
  PORT: z.coerce.number().optional().default(3000)
})
export type Config = z.infer<typeof ConfigSchema>
