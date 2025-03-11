import { zc } from '@safe-global/safenet-nestjs-shared'
import { TenderlySimulation } from 'src/modules/simulation/simulation.types'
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

export const simulationRequestDTOSchema = z.object({
  safe: zc.address(),
  safeTxHash: zc.hash()
})

export type SimulationRequestDTO = z.infer<typeof simulationRequestDTOSchema>

export const simulationResultDTOSchema = z
  .object({
    simulation: z.object({
      status: z.boolean(),
      id: z.string()
    }),
    transaction: z.object({
      call_trace: z.array(
        z.object({
          input: z.string(),
          error: z.string().optional()
        })
      ),
      logs: z.array(z.any()),
      error_message: z.string().optional(),
      error_info: z
        .object({
          address: zc.address(),
          error_message: z.string()
        })
        .optional()
    })
  })
  .required()

export type SimulationResultDTO = z.infer<typeof simulationResultDTOSchema>

/**
 * Helper function to only return fields that we actually use in the wallet interface
 *
 * @param result Simulation Result from the Tenderly API
 * @returns DTO object to return to request
 */
export const mapSimulationResult = (result: TenderlySimulation): SimulationResultDTO => ({
  simulation: {
    id: result.simulation.id,
    status: result.simulation.status
  },
  transaction: {
    error_message: result.transaction.error_message,
    error_info: result.transaction.error_info,
    call_trace: result.transaction.call_trace,
    logs: result.transaction.transaction_info.call_trace.logs
  }
})
