import { ExecTransactionDTO } from '../dto/exectransaction.dto'
import { SimulationResult, SimulationResultStatus } from '../dto/simulation.dto'

export abstract class GuaranteeCheck {
  constructor(public readonly id: string) {}

  abstract check(request: ExecTransactionDTO): Promise<SimulationResult>

  failure(message: string, metadata?: any): SimulationResult {
    return this.makeResponse(SimulationResultStatus.failure, metadata, message)
  }

  success(metadata?: any): SimulationResult {
    return this.makeResponse(SimulationResultStatus.success, metadata)
  }

  skipped(metadata?: any): SimulationResult {
    return this.makeResponse(SimulationResultStatus.skipped, metadata)
  }

  pending(metadata?: any): SimulationResult {
    return this.makeResponse(SimulationResultStatus.pending, metadata)
  }

  private makeResponse(status: SimulationResultStatus, metadata?: any, message?: string): SimulationResult {
    return { guarantee: this.id, status, metadata, message }
  }
}
