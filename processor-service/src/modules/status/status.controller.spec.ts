import { Test, TestingModule } from '@nestjs/testing'
import { JSONRPCSample, mockRPCCall } from '../../libs/test/test.utils'
import { ConfigService } from '@nestjs/config'
import { StatusController } from './status.controller'
import { StatusService } from './status.service'
import { JSONRPCService } from '../json-rpc/json-rpc.service'
import { SafenetService } from '../safenet/safenet.service'
import { TestDbModule } from '../../libs/test/test-db.module'

export const eth_blockNumber: JSONRPCSample = {
  request: {
    method: 'eth_blockNumber',
    id: 1,
    params: [],
    jsonrpc: '2.0'
  },
  response: {
    id: 1,
    jsonrpc: '2.0',
    result: '0x9'
  }
}

describe('Status Controller', () => {
  let statusController: StatusController
  let configService: ConfigService
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [TestDbModule],
      controllers: [StatusController],
      providers: [StatusService, JSONRPCService, SafenetService]
    })
      .overrideProvider(SafenetService)
      .useValue({})
      .compile()

    statusController = app.get<StatusController>(StatusController)
    configService = app.get<ConfigService>(ConfigService)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('about', () => {
    it('should return the /about response', async () => {
      const result = statusController.about()
      expect(result).toEqual({
        name: 'processor-service',
        version: expect.any(String),
        config: {
          chains: configService.get('chains'),
          guards: configService.get('guards'),
          tokens: configService.get('tokens'),
          processors: configService.get('processors.safes'),
          guarantees: configService.get('guarantees')
        }
      })
    })
  })

  describe('health', () => {
    it('should return the /health response (UP)', async () => {
      mockRPCCall('https://rpc_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_base_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_op_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_op_gnosis_chiado.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)

      const result = await statusController.health()
      expect(result).toEqual({
        status: 'UP',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: {
              status: 'UP'
            },
            11155111: {
              status: 'UP'
            },
            11155420: {
              status: 'UP'
            },
            84532: {
              status: 'UP'
            }
          }
        }
      })
    })

    it('should return the /health response (DEGRADED)', async () => {
      mockRPCCall('https://rpc_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_base_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      mockRPCCall('https://rpc_op_sepolia.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)
      //mockRPCCall('https://rpc_op_gnosis_chiado.m00ck.com', eth_blockNumber.request, eth_blockNumber.response)

      const result = await statusController.health()
      expect(result).toEqual({
        status: 'DEGRADED',
        connections: {
          database: { status: 'UP' },
          rpc: {
            10200: {
              status: 'DOWN',
              error: expect.any(String)
            },
            11155111: {
              status: 'UP'
            },
            11155420: {
              status: 'UP'
            },
            84532: {
              status: 'UP'
            }
          }
        }
      })
    })
  })
})
