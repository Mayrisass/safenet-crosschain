import { Controller, Get, Inject, Logger } from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { zodToOpenAPI } from 'nestjs-zod'

import { AboutDTO, AboutDTOSchema } from './dto/about.dto'
import { HealthDTO, HealthDTOSchema } from './dto/health.dto'
import { StatusService } from './status.service'

@ApiTags('Status')
@Controller()
export class StatusController {
  private readonly logger: Logger = new Logger(StatusController.name)

  constructor(
    @Inject(StatusService)
    private readonly statusService: StatusService
  ) {}

  @ApiOperation({ summary: 'Get service information' })
  @ApiResponse({
    status: 200,
    description: 'Returns information and configuration of the service',
    schema: zodToOpenAPI(AboutDTOSchema)
  })
  @Get('/about')
  about(): AboutDTO {
    const config = this.statusService.getConfig()
    return {
      name: '@safe-global/safenet-processor-service',
      version: process.env.APPLICATION_VERSION ?? '',
      buildNumber: process.env.APPLICATION_BUILD_NUMBER ?? '',
      config
    }
  }

  @ApiOperation({ summary: 'Health checks' })
  @ApiResponse({
    status: 200,
    description: 'Returns the health status of the service.',
    schema: zodToOpenAPI(HealthDTOSchema),
    example: { status: 'UP', connections: { database: { status: 'UP' }, rpc: { 1: { status: 'UP' } } } }
  })
  @Get('/health')
  async health(): Promise<HealthDTO> {
    const databaseStatus = await this.statusService.getDatabaseStatus()
    const ethereumNodeStatus = await this.statusService.getEthereumNodeStatus()
    const eventsListeners = await this.statusService.getEventsListenersStatus()

    const globalStatus = [...Object.values(ethereumNodeStatus), databaseStatus, ...eventsListeners].every(
      (status) => status.status === 'UP'
    )
      ? 'UP'
      : 'DEGRADED'

    return {
      status: globalStatus,
      connections: {
        database: databaseStatus,
        rpc: ethereumNodeStatus,
        eventsListeners
      }
    }
  }
}
