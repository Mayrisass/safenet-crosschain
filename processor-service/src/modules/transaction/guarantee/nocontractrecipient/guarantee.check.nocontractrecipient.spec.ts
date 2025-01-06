import { createMock } from '@golevelup/ts-jest'
import { Test, TestingModule } from '@nestjs/testing'
import { CHAINS, Safe, SafeNotDeployedError, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import { zeroAddress } from 'viem'

import { EthereumService } from '../../../../libs/ethereum/ethereum.service'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { SimulationResultStatus } from '../../dto/simulation.dto'
import { NoContractRecipientGuaranteeCheck } from './guarantee.check.nocontractrecipient'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const RECIPIENT = '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'

const SAFE: Safe = {
  chainId: CHAINS.SEPOLIA,
  address: SAFE_ADDR,
  owners: ['0x0000000000000000000000000000000000000001'],
  threshold: 1,
  nonce: 0,
  version: '1.3.0',
  guard: '0x865544E0599589BA604b0449858695937d571382',
  fallbackHandler: zeroAddress,
  modules: [],
  singleton: '0x29fcb43b46531bca003ddc8fcb67ffe91900c762'
}

const request: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: zeroAddress,
  safeTx: {
    safe: SAFE_ADDR,
    chainId: CHAINS.BASE_SEPOLIA,
    safeTxHash: '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450',
    to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
    value: 0n,
    data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
    operation: '0',
    safeTxGas: 0n,
    baseGas: 0n,
    gasPrice: 0n,
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    signatures:
      '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f',
    dataDecoded: {
      method: 'transfer',
      parameters: [
        {
          name: 'to',
          type: 'address',
          value: RECIPIENT
        },
        {
          name: 'amount',
          type: 'uint256',
          value: '10000000000000000'
        }
      ]
    }
  },
  spends: [
    {
      token: 'USDC',
      amount: 10000n
    }
  ],
  debits: [],
  records: []
}

describe('NoContractRecipientGuaranteeCheck', () => {
  let service: NoContractRecipientGuaranteeCheck
  let ethereumService: EthereumService
  let safeTransactionService: SafeTransactionService

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [NoContractRecipientGuaranteeCheck]
    })
      .useMocker(createMock)
      .compile()

    service = module.get<NoContractRecipientGuaranteeCheck>(NoContractRecipientGuaranteeCheck)
    ethereumService = module.get<EthereumService>(EthereumService)
    safeTransactionService = module.get<SafeTransactionService>(SafeTransactionService)
  })

  it('should return an error the recipient is not a safe nor an EOA', async () => {
    jest
      .spyOn(safeTransactionService, 'loadSafe')
      .mockRejectedValue(new SafeNotDeployedError(CHAINS.SEPOLIA, SAFE_ADDR))
    jest.spyOn(ethereumService, 'getCode').mockResolvedValue('0x1122')

    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.failure)
    expect(result.message).toBe(`Recipient ${RECIPIENT} is not a contract or a Safe`)
  })

  it('should succeed if the recipient is a Safe', async () => {
    jest.spyOn(safeTransactionService, 'loadSafe').mockResolvedValue(SAFE)
    jest.spyOn(ethereumService, 'getCode').mockResolvedValue('0x1122')

    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.success)
  })

  it('should succeed if the recipient is an EOA', async () => {
    jest
      .spyOn(safeTransactionService, 'loadSafe')
      .mockRejectedValue(new SafeNotDeployedError(CHAINS.SEPOLIA, SAFE_ADDR))
    jest.spyOn(ethereumService, 'getCode').mockResolvedValue(undefined)

    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.success)
  })

  it('should skipped if the request is not a transfer', async () => {
    jest
      .spyOn(safeTransactionService, 'loadSafe')
      .mockRejectedValue(new SafeNotDeployedError(CHAINS.SEPOLIA, SAFE_ADDR))
    jest.spyOn(ethereumService, 'getCode').mockResolvedValue(undefined)

    const result = await service.check({
      ...request,
      safeTx: { ...request.safeTx, dataDecoded: { method: 'not_a_transfer' } }
    })
    expect(result.status).toBe(SimulationResultStatus.skipped)
  })
})
