import { Injectable, Inject, Logger } from '@nestjs/common'
import { ConfigService } from '@nestjs/config'

import { SimulationError } from './simulation.error'
import { SimulationConfig, TenderlySimulatePayload, TenderlySimulation } from './simulation.types'

export const getTenderlyApi = (account: string, project: string) =>
  `https://api.tenderly.co/api/v1/account/${account}/project/${project}`

@Injectable()
export class SimulationService {
  private simulationConfig: SimulationConfig
  private logger: Logger = new Logger(SimulationService.name)
  private simulateEndpoint: string

  constructor(
    @Inject(ConfigService)
    private readonly configService: ConfigService
  ) {
    this.simulationConfig = this.configService.getOrThrow<SimulationConfig>('tenderly_config')
    this.simulateEndpoint = `${getTenderlyApi(this.simulationConfig.accountName, this.simulationConfig.projectName)}/simulate`
  }

  private async sendRequest<Req, Resp>(endpoint: string, body: Req): Promise<Resp> {
    return fetch(endpoint, {
      body: body ? JSON.stringify(body) : undefined,
      headers: {
        'X-Access-Key': this.simulationConfig.accessKey
      },
      method: 'POST'
    }).then((res) => {
      if (res.ok) {
        return res.json() as Promise<Resp>
      }
      return res.json().then((data) => {
        throw new SimulationError<Req>(body, res.status, data?.error?.message)
      })
    })
  }

  async simulateTransaction(transaction: TenderlySimulatePayload) {
    const simulation = await this.sendRequest<TenderlySimulatePayload, TenderlySimulation>(
      this.simulateEndpoint,
      transaction
    )
    this.logger.debug('Simulation finished, published simulation with id', simulation.simulation.id)
    return simulation
  }
}
