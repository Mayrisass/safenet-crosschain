import { z } from 'zod'

export enum SimulationResultStatus {
  success = 'success',
  failure = 'failure',
  skipped = 'skipped',
  pending = 'pending'
}

export const simulationResultSchema = z.object({
  guarantee: z.string(),
  status: z.nativeEnum(SimulationResultStatus),
  message: z.string().optional(),
  metadata: z.any().optional()
})
export type SimulationResult = z.infer<typeof simulationResultSchema>

export const simulationResultDTOSchema = z
  .object({
    hasError: z.boolean(),
    hasPending: z.boolean(),
    results: simulationResultSchema.array()
  })
  .required()

export type SimulationResultDTO = z.infer<typeof simulationResultDTOSchema>
