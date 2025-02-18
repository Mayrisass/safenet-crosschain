import { createMock } from '@golevelup/ts-jest'
import { HttpStatus, INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { CHAINS, EthereumERC20Service } from '@safe-global/safenet-nestjs-shared'
import supertest from 'supertest'
import { zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { AccountService } from '../account/account.service'
import { AllowanceService } from '../allowance/allowance.service'
import { SettlementPersistence } from '../persistence/settlement.persistence'
import { BalanceModule } from './balance.module'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'

describe('BalanceController', () => {
  let ethereumERC20Service: EthereumERC20Service
  let settlementPersistence: SettlementPersistence
  let allowanceService: AllowanceService
  let accountService: AccountService
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, BalanceModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    settlementPersistence = app.get(SettlementPersistence)
    accountService = app.get(AccountService)
    allowanceService = app.get(AllowanceService)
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
          { chainId: CHAINS.SEPOLIA, address: SAFE_ADDR, guard: '0x0' },
          { chainId: CHAINS.BASE_SEPOLIA, address: SAFE_ADDR, guard: '0x0' }
        ],
        guarantees: []
      })
    })

    it('should return a Safenet Balance', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000000n) // First call (source chain balance), USDC
        .mockResolvedValueOnce(1000000n) // second call (destination chain balance), USDC

      jest.spyOn(settlementPersistence, 'getProcessingBySafeAndToken').mockResolvedValue([])

      const { status, body } = await supertest(app.getHttpServer()).get(`/balances/${SAFE_ADDR}`)

      expect(status).toBe(HttpStatus.OK)
      expect(body).toMatchObject({
        USDC: {
          total: (1000000000n + 1000000n).toString(),
          breakdown: {
            [CHAINS.SEPOLIA]: {
              address: expect.any(String),
              total: '1000000000',
              balance: '1000000000',
              pendingSettlements: '0',
              allowances: '0'
            },
            [CHAINS.BASE_SEPOLIA]: {
              address: expect.any(String),
              total: '1000000',
              balance: '1000000',
              pendingSettlements: '0',
              allowances: '0'
            }
          }
        }
      })
    })

    it('should return a Safenet Balance including processing settlement and allowances', async () => {
      jest
        .spyOn(ethereumERC20Service, 'getBalance')
        .mockResolvedValueOnce(1000000n) // first call (spend chain balance), USDC
        .mockResolvedValueOnce(1000000000n) // second call (debit chain balance), USDC

      jest
        .spyOn(settlementPersistence, 'getProcessingBySafeAndToken')
        .mockResolvedValueOnce([
          {
            chainId: CHAINS.SEPOLIA,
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
            index: 0,
            safe: SAFE_ADDR
          }
        ])
        .mockResolvedValueOnce([])

      jest.spyOn(allowanceService, 'loadAllowancesWithValues').mockResolvedValueOnce([
        {
          chainId: CHAINS.SEPOLIA,
          safe: SAFE_ADDR,
          token: 'USDC',
          spender: '0x0',
          value: 2000n
        }
      ])

      const { status, body } = await supertest(app.getHttpServer()).get(`/balances/${SAFE_ADDR}`)

      expect(status).toBe(HttpStatus.OK)
      expect(body).toMatchObject({
        USDC: {
          total: (1000000n + 1000000000n - 1000n - 2000n).toString(),
          breakdown: {
            [CHAINS.SEPOLIA]: {
              address: expect.any(String),
              total: (1000000n - 1000n - 2000n).toString(),
              balance: '1000000',
              pendingSettlements: '1000',
              allowances: '2000'
            },
            [CHAINS.BASE_SEPOLIA]: {
              address: expect.any(String),
              total: '1000000000',
              balance: '1000000000',
              pendingSettlements: '0',
              allowances: '0'
            }
          }
        }
      })
    })
  })
})
