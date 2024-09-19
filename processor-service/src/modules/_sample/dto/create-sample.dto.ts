import { z } from 'zod'

export const createSampleDTOSchema = z
  .object({
    message: z.string()
  })
  .required()

export type CreateSampleDTO = z.infer<typeof createSampleDTOSchema>
