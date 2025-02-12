import { createMock } from '@golevelup/ts-jest'
import { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { SafeCreationInfoResponse } from '@safe-global/api-kit'
import {
  CHAINS,
  EthereumERC20Service,
  EthereumService,
  generateAccount,
  randomBigInt,
  randomHex,
  SafeTransactionService
} from '@safe-global/safenet-nestjs-shared'
import { TransactionReceipt } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { AllowanceModule } from './allowance.module'
import { AllowanceService } from './allowance.service'
import { makeApprovalEvent } from './allowance.test.utils'

const USDC_ADDRESS = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'

describe('AllowanceService', () => {
  let allowanceService: AllowanceService
  let safeTransactionService: SafeTransactionService
  let ethereumService: EthereumService
  let ethereumERC20Service: EthereumERC20Service
  let app: INestApplication

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({
      imports: [TestModules, AllowanceModule]
    })
      .useMocker(createMock)
      .compile()

    app = moduleFixture.createNestApplication()
    await app.init()

    allowanceService = app.get<AllowanceService>(AllowanceService)
    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
    ethereumService = app.get<EthereumService>(EthereumService)
    ethereumERC20Service = app.get<EthereumERC20Service>(EthereumERC20Service)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('saveAllowanceSpender & getAllowanceSpendersByChainIdAndSafeAndToken', () => {
    it('should save the allowance spenders', async () => {
      const chainId = CHAINS.SEPOLIA
      const safe = generateAccount().address
      const token = generateAccount().address
      const spender = generateAccount().address

      const allowances = [
        {
          chainId,
          safe,
          token,
          spender
        }
      ]

      await allowanceService.saveAllowanceSpender(allowances)

      const savedAllowances = await allowanceService.getAllowanceSpendersByChainIdAndSafeAndToken(chainId, safe, token)
      expect(savedAllowances.length).toBe(1)
      expect(savedAllowances[0]).toMatchObject(allowances[0])
    })
  })

  describe('loadPastAllowancesSpenders', () => {
    it('should load the past allowance spenders', async () => {
      const chainId = CHAINS.SEPOLIA
      const token = USDC_ADDRESS
      const safe = generateAccount().address
      const spender1 = generateAccount().address
      const spender2 = generateAccount().address
      const transactionHash = randomHex()
      const blockNumber = randomBigInt()

      // Mock the safe creation
      jest.spyOn(safeTransactionService, 'getSafeCreation').mockResolvedValue(
        createMock<SafeCreationInfoResponse>({
          transactionHash
        })
      )

      // Mock the transaction receipt
      jest.spyOn(ethereumService, 'getTransactionReceipt').mockResolvedValue(
        createMock<TransactionReceipt>({
          blockNumber
        })
      )

      // Make events and mock getLogs
      const event1 = makeApprovalEvent({
        chainId,
        token,
        owner: safe,
        spender: spender1,
        value: 1000n
      })
      const event2 = makeApprovalEvent({
        chainId,
        token,
        owner: safe,
        spender: spender2,
        value: 2000n
      })
      const event3 = makeApprovalEvent({
        chainId,
        token,
        owner: safe,
        spender: spender2,
        value: 10000n
      })
      jest.spyOn(ethereumService, 'getLogs').mockResolvedValue([event1, event2, event3])

      // Load the past allowance spenders
      const allowances = await allowanceService.loadPastAllowancesSpenders(safe, chainId)

      // Assert the past allowance spenders: spender1 and spender2
      expect(allowances.length).toBe(2)
      expect(allowances[0]).toMatchObject({
        chainId,
        safe,
        token,
        spender: spender1
      })
      expect(allowances[1]).toMatchObject({
        chainId,
        safe,
        token,
        spender: spender2
      })
    })
  })

  describe('loadAllowancesWithValues', () => {
    it('should load the allowances with values', async () => {
      const chainId = CHAINS.SEPOLIA
      const token = USDC_ADDRESS
      const safe = generateAccount().address
      const spender = generateAccount().address

      await allowanceService.saveAllowanceSpender([
        {
          chainId,
          safe,
          token,
          spender
        }
      ])

      // Mock the allowance value
      const allowanceValue = 1000n
      jest.spyOn(ethereumERC20Service, 'getAllowance').mockResolvedValue(allowanceValue)

      const allowances = await allowanceService.loadAllowancesWithValues(chainId, safe, token)
      expect(allowances.length).toBe(1)
      expect(allowances[0]).toMatchObject({
        chainId,
        safe,
        token,
        spender,
        value: allowanceValue
      })
    })
  })
})
