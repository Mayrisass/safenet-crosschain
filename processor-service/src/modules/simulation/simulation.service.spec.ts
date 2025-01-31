import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, generateAccount, randomHex } from '@safe-global/safenet-nestjs-shared'
import nock from 'nock'

import { TestModules } from '../../libs/test/test.module'
import { SimulationError } from './simulation.error'
import { SimulationModule } from './simulation.module'
import { getTenderlyApi, SimulationService } from './simulation.service'

describe('SimulationService', () => {
  let app: INestApplication
  let simulationService: SimulationService

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, SimulationModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    simulationService = app.get<SimulationService>(SimulationService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })
  it('should return SimulationError if the simulation fails', () => {
    nock(`${getTenderlyApi('test', 'test')}`)
      .post('/simulate')
      .reply(HttpStatus.BAD_REQUEST, {
        id: '596b1dc7-af60-477b-aab3-6c93eb92ddfa',
        slug: 'bad_request',
        message: 'Bad request input parameters'
      })

    expect(
      simulationService.simulateTransaction({
        from: generateAccount().address,
        gas: 0,
        input: randomHex(),
        network_id: CHAINS.SEPOLIA.toString(),
        to: generateAccount().address
      })
    ).rejects.toThrow(SimulationError)
  })

  it('should return the simulation result if the simulation succeeds', () => {
    const mockSimulationResult = {
      simulation: {
        id: '0000-1111-2222-3333',
        status: true
      },
      transaction: {
        call_trace: []
      }
    }
    nock(`${getTenderlyApi('test', 'test')}`)
      .post('/simulate')
      .reply(HttpStatus.OK, mockSimulationResult)

    expect(
      simulationService.simulateTransaction({
        from: generateAccount().address,
        gas: 0,
        input: randomHex(),
        network_id: CHAINS.SEPOLIA.toString(),
        to: generateAccount().address
      })
    ).resolves.toEqual(mockSimulationResult)
  })
})
