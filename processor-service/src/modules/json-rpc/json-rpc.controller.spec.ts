import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, JSONRPCSample, mockRPCCall } from '@safe-global/safenet-nestjs-shared'
import nock from 'nock'
import supertest from 'supertest'
import { Address, encodeFunctionData, erc20Abi, Hex, numberToHex } from 'viem'

import { EthereumEventListenerService } from '../../libs/ethereum/ethereum.eventslistener.service'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { BalanceService } from '../balance/balance.service'
import { JSONRPCModule } from './json-rpc.module'
import { JSONRPCService } from './json-rpc.service'

const CHAIN_ID = CHAINS.SEPOLIA
const RPC_ENDPOINT = 'https://rpc_sepolia.m00ck.com' // match .env.test.yaml
const USDC_ADDRESS = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' // match .env.test.yaml
const SAFENET_BALANCE = 1000000000n // 1000.000000 USDC

const eth_getTransactionCount: JSONRPCSample = {
  request: {
    method: 'eth_getTransactionCount',
    params: ['0x0000000000000000000000000000000000000001', 'latest'],
    id: 17,
    jsonrpc: '2.0'
  },
  response: {
    id: 17,
    jsonrpc: '2.0',
    result: '0x9'
  }
}

const eth_getBlockByNumber: JSONRPCSample = {
  request: {
    method: 'eth_getBlockByNumber',
    params: ['latest', false],
    id: 18,
    jsonrpc: '2.0'
  },
  response: {
    id: 18,
    jsonrpc: '2.0',
    result: {
      baseFeePerGas: '0x322f195d1e',
      blobGasUsed: '0x60000'
    }
  }
}

const eth_call = (to: Address, data: Hex, result?: Hex): JSONRPCSample => ({
  request: {
    method: 'eth_call',
    params: [
      {
        to,
        data
      },
      'latest'
    ],
    id: 19,
    jsonrpc: '2.0'
  },
  response: {
    id: 19,
    jsonrpc: '2.0',
    result: result || '0x'
  }
})

describe('JSONRPCController', () => {
  let service: JSONRPCService
  let balanceService: BalanceService
  let app: INestApplication

  beforeEach(async () => {
    // Why we're mocking the EthereumEventListenerService:
    // The JSON-RPC Service imports the SafenetService which in turn imports the EthereumEventListenerService
    // Because we're mocking many dependencies, the EthereumEventListenerService fails to properly clean up because somewhere in the tree something is mocked..
    // There are two solutions to this:
    // 1. Figure out which mock is causing the issue and fix that one
    // 2. Mock the EthereumEventListenerService
    // Since the EthereumEventListenerService is irrelevant to this test suite, we just mock it
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, JSONRPCModule]
    })
      .overrideProvider(EthereumEventListenerService)
      .useValue(createMock<EthereumEventListenerService>())
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    service = app.get<JSONRPCService>(JSONRPCService)
    balanceService = app.get(BalanceService)
  })

  afterAll(async () => {
    nock.cleanAll()

    await app.close()
  })

  describe('POST /jsonrpc/:chainId', () => {
    describe('forwarding requests', () => {
      it('should fail with a non supported network', async () => {
        await supertest(app.getHttpServer())
          .post('/jsonrpc/0')
          .send(eth_getTransactionCount.request)
          .expect((res) => {
            expect(res.statusCode).toBe(HttpStatus.BAD_REQUEST)
            expect(res.body.message).toMatch(/Invalid Chain ID/i)
          })
      })

      it('should succesfully forward a single request (eth_getTransactionCount)', async () => {
        const { request, response } = eth_getTransactionCount
        mockRPCCall(RPC_ENDPOINT, request, response)

        await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send(request).expect(response)
      })

      it('should succesfully forward a multi request (eth_getTransactionCount, eth_getBlockByNumber)', async () => {
        const { request: req1, response: resp1 } = eth_getTransactionCount
        const { request: req2, response: resp2 } = eth_getBlockByNumber
        mockRPCCall(RPC_ENDPOINT, req1, resp1)
        mockRPCCall(RPC_ENDPOINT, req2, resp2)

        const result = await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send([req1, req2]).expect(200)
        expect(result.body).toEqual(expect.arrayContaining([resp1, resp2]))
      })

      it('should fail due to invalid eth_call params', async () => {
        const invalidRequest = {
          method: 'eth_call',
          params: [
            {
              to: 'NotAnAddress',
              data: '0x70a08231000000000000000000000000e21fdffc37166e9ba5e901d2dc972bd9ceddf389'
            },
            'latest'
          ],
          id: 19,
          jsonrpc: '2.0'
        }

        await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send(invalidRequest).expect({
          statusCode: HttpStatus.BAD_REQUEST,
          message: 'Validation failed: to: Invalid Address'
        })
      })

      it('should succesfully forward a single eth_call (contract address not overriden)', async () => {
        const unknown_contract = '0x0000000000000000000000000000000000000001'
        const data = '0x06fdde03' //name()
        const { request, response } = eth_call(unknown_contract, data)
        mockRPCCall(RPC_ENDPOINT, request, response)

        await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send(request).expect(response)
      })

      it('should succesfully forward a single eth_call (contract function not overriden)', async () => {
        const known_contract = USDC_ADDRESS
        const data = '0x06fdde03' //name()
        const { request, response } = eth_call(known_contract, data)
        mockRPCCall(RPC_ENDPOINT, request, response)

        await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send(request).expect(response)
      })
    })

    describe('override balanceOf', () => {
      it('should override a USDC.balanceOf eth_call with the safenet balance', async () => {
        const spy = jest.spyOn(service, 'forward')
        jest.spyOn(balanceService, 'getBalance').mockResolvedValue({ USDC: SAFENET_BALANCE })

        const knownContract = USDC_ADDRESS
        const data = encodeFunctionData({
          abi: erc20Abi,
          functionName: 'balanceOf',
          args: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb']
        })
        const ethCallResult = numberToHex(0, { size: 32 }) // balance on target chain
        const { request, response } = eth_call(knownContract, data, ethCallResult)
        const expectedResult = { ...response, result: numberToHex(Number(SAFENET_BALANCE), { size: 32 }) } // balance on source chain (safenet)

        // Call overriden by overrideBalanceOf and not forwarded
        mockRPCCall(RPC_ENDPOINT, request, response)

        await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send(request).expect(expectedResult)

        expect(spy).toHaveBeenCalledTimes(0)
      })
    })

    describe('override tryAggregate', () => {
      it('should override a MultiCall3.tryAggregate eth_call and decoding each sub-call', async () => {
        jest.spyOn(balanceService, 'getBalance').mockResolvedValue({ USDC: SAFENET_BALANCE })

        const spy = jest.spyOn(service, 'forward')

        const multicall3 = '0xcA11bde05977b3631167028862bE2a173976CA11' //MultiCall3
        const data =
          '0xbce38bd7000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000009000000000000000000000000000000000000000000000000000000000000012000000000000000000000000000000000000000000000000000000000000001c00000000000000000000000000000000000000000000000000000000000000260000000000000000000000000000000000000000000000000000000000000030000000000000000000000000000000000000000000000000000000000000003a0000000000000000000000000000000000000000000000000000000000000044000000000000000000000000000000000000000000000000000000000000004e0000000000000000000000000000000000000000000000000000000000000058000000000000000000000000000000000000000000000000000000000000006200000000000000000000000000625afb445c3b6b7b929342a04a22599fd5dbb590000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b700000000000000000000000000000000000000000000000000000000000000000000000000000000b4f1737af37711e9a5890d9510c9bb60e170cb0d0000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b700000000000000000000000000000000000000000000000000000000000000000000000000000000eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee0000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b700000000000000000000000000000000000000000000000000000000000000000000000000000000d3f3d46febcd4cdaa2b83799b7a5cdcb69d135de0000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7000000000000000000000000000000000000000000000000000000000000000000000000000000001f9840a85d5af5bf1d1762f925bdaddc4201f9840000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b700000000000000000000000000000000000000000000000000000000000000000000000000000000be72e441bf55620febc26715db68d3494213d8cb0000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7000000000000000000000000000000000000000000000000000000000000000000000000000000001c7d4b196cb0c7b01d743fbc6116a902379c72380000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b70000000000000000000000000000000000000000000000000000000000000000000000000000000058eb19ef91e8a6327fed391b51ae1887b833cc910000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b700000000000000000000000000000000000000000000000000000000000000000000000000000000fff9976782d46cc05630d1f6ebab18b2324d6b140000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002470a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b700000000000000000000000000000000000000000000000000000000'
        const expectedResult =
          '0x00000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000009000000000000000000000000000000000000000000000000000000000000012000000000000000000000000000000000000000000000000000000000000001a0000000000000000000000000000000000000000000000000000000000000022000000000000000000000000000000000000000000000000000000000000002800000000000000000000000000000000000000000000000000000000000000300000000000000000000000000000000000000000000000000000000000000038000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000480000000000000000000000000000000000000000000000000000000000000050000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000075538636287289836000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000400000000000000000000000000000000000000000000000000000000000000020000000000000000000000000000000000000000000000000000000003b9aca0000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000040000000000000000000000000000000000000000000000000000000000000002000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000004000000000000000000000000000000000000000000000000000000000000000200000000000000000000000000000000000000000000000000000000000000000'

        const { request, response } = eth_call(multicall3, data, expectedResult)

        // Mock all sub-calls
        const { request: req1, response: resp1 } = eth_call(
          '0x0625aFB445C3B6B7B929342a04A22599fd5dBB59',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req1, resp1)

        const { request: req2, response: resp2 } = eth_call(
          '0xB4F1737Af37711e9A5890D9510c9bB60e170CB0D',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000075538636287289836'
        )
        mockRPCCall(RPC_ENDPOINT, req2, resp2)

        const { request: req3, response: resp3 } = eth_call(
          '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x'
        )
        mockRPCCall(RPC_ENDPOINT, req3, resp3)

        const { request: req4, response: resp4 } = eth_call(
          '0xd3f3d46FeBCD4CdAa2B83799b7A5CdcB69d135De',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req4, resp4)

        const { request: req5, response: resp5 } = eth_call(
          '0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req5, resp5)

        const { request: req6, response: resp6 } = eth_call(
          '0xbe72E441BF55620febc26715db68d3494213D8Cb',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req6, resp6)

        // Call overriden by overrideBalanceOf and not forwarded
        const { request: req7, response: resp7 } = eth_call(
          '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req7, resp7)

        const { request: req8, response: resp8 } = eth_call(
          '0x58Eb19eF91e8A6327FEd391b51aE1887b833cc91',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req8, resp8)

        const { request: req9, response: resp9 } = eth_call(
          '0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14',
          '0x70a08231000000000000000000000000aede5720cedf24c476249f0826acb87b839a84b7',
          '0x0000000000000000000000000000000000000000000000000000000000000000'
        )
        mockRPCCall(RPC_ENDPOINT, req9, resp9)

        await supertest(app.getHttpServer()).post(`/jsonrpc/${CHAIN_ID}`).send(request).expect(response)

        expect(spy).toHaveBeenCalledTimes(8) // but not 9 because one is USDC.balanceOf -> overridden
      })
    })
  })
})
