import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'
import { zeroAddress } from 'viem'

import { EthereumERC20Service } from '../../libs/ethereum/ethereum.erc20.service'
import { TestConfigModule } from '../../libs/test/test-config.module'
import { AccountService } from '../account/account.service'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { BalanceModule } from './balance.module'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const CHAIN_ID_BASE_SEPOLIA = CHAINS.BASE_SEPOLIA
const CHAIN_ID_SEPOLIA = CHAINS.SEPOLIA

describe('BalanceController', () => {
  let ethereumERC20Service: EthereumERC20Service
  let settlementPersistence: SettlementPersistence
  let accountService: AccountService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestConfigModule, BalanceModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    settlementPersistence = app.get(SettlementPersistence)
    accountService = app.get(AccountService)
    ethereumERC20Service = app.get(EthereumERC20Service)
  })

  afterEach(async () => {
    await app.close()
  })

  describe('GET /balances/:safe', () => {
    beforeEach(async () => {
      jest.spyOn(accountService, 'getAccountByHandle').mockResolvedValue({
        handle: SAFE_ADDR,
        safes: [
          { chainId: CHAIN_ID_SEPOLIA, address: SAFE_ADDR, guard: '0x0' },
          { chainId: CHAIN_ID_BASE_SEPOLIA, address: SAFE_ADDR, guard: '0x0' }
        ],
        guarantees: []
      })
    })

    it('should return a Safenet Balance', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance), USDC
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance), USDC
        .mockResolvedValueOnce(0n) // third call (source chain balance), DAI
        .mockResolvedValueOnce(73n) // fourth call (destination chain balance), DAI

      jest.spyOn(settlementPersistence, 'getProcessingBySafeAndToken').mockResolvedValue([])

      await supertest(app.getHttpServer())
        .get(`/balances/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          USDC: (1000000000n + 1000000n).toString(),
          DAI: 73n.toString()
        })
    })

    it('should return a Safenet Balance including processing safenet txs amount', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance), USDC
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance), USDC
        .mockResolvedValueOnce(0n) // third call (source chain balance), DAI
        .mockResolvedValueOnce(73n) // fourth call (destination chain balance), DAI

      jest
        .spyOn(settlementPersistence, 'getProcessingBySafeAndToken')
        .mockResolvedValueOnce([
          {
            chainId: 11155111,
            amount: 1000n,
            token: 'USDC',
            status: 'PENDING',
            initTxHash: undefined,
            executionTxHash: undefined,
            feeBeneficiary: zeroAddress,
            feeAmount: 0n,
            id: expect.any(String),
            createdAt: expect.any(Date),
            updatedAt: expect.any(Date),
            transaction: expect.anything(),
            index: 0
          }
        ])
        .mockResolvedValueOnce([])

      await supertest(app.getHttpServer())
        .get(`/balances/${SAFE_ADDR}`)
        .expect(HttpStatus.OK)
        .expect({
          USDC: (1000000000n + 1000000n - 1000n).toString(),
          DAI: 73n.toString()
        })
    })
  })
})
