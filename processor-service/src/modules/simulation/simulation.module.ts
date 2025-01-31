import { Module } from '@nestjs/common'

import { SimulationService } from './simulation.service'

@Module({
  imports: [],
  providers: [SimulationService],
  controllers: [],
  exports: [SimulationService]
})
export class SimulationModule {}
