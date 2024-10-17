import { z } from 'zod'

export const simulationResultDTOSchema = z
  .object({
    hasError: z.boolean(),
    results: z
      .object({
        guarantee: z.string(),
        success: z.boolean(),
        message: z.string().optional()
      })
      .required()
      .array()
  })
  .required()

export type SimulationResultDTO = z.infer<typeof simulationResultDTOSchema>
