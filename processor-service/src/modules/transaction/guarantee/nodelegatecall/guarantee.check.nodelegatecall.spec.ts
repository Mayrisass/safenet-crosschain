import { HttpStatus } from '@nestjs/common'
import { Test, TestingModule } from '@nestjs/testing'
import { CHAINS, SafeTransactionService } from '@safe-global/safenet-nestjs-shared'
import nock from 'nock'
import { zeroAddress } from 'viem'

import { TestConfigModule } from '../../../../libs/test/test-config.module'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { SimulationResultStatus } from '../../dto/simulation.dto'
import { NoDelegateCallGuaranteeCheck } from './guarantee.check.nodelegatecall'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'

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
      '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f'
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

const makeKnownContractResponse = (trustedForDelegateCall: boolean) => ({
  address: request.safeTx.to,
  name: 'MultiSend',
  displayName: 'Safe: MultiSend 1.3.0',
  logoUri: 'https://logo.net/img.png',
  contractAbi: null,
  trustedForDelegateCall
})

describe('NoDelegateCallGuaranteeCheck', () => {
  let service: NoDelegateCallGuaranteeCheck

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      imports: [TestConfigModule],
      providers: [NoDelegateCallGuaranteeCheck, SafeTransactionService]
    }).compile()

    service = module.get<NoDelegateCallGuaranteeCheck>(NoDelegateCallGuaranteeCheck)
  })

  it('should throw an error if the operation is a delegatecall and the contract is not trusted for delegatecall', async () => {
    nock('https://safe-transaction-base-sepolia.safe.global/')
      .get(`/api/v1/contracts/${request.safeTx.to}/`)
      .reply(HttpStatus.OK, makeKnownContractResponse(false))

    const result = await service.check({ ...request, safeTx: { ...request.safeTx, operation: '1' } })
    expect(result.status).toBe(SimulationResultStatus.failure)
    expect(result.message).toBe(`Contract 0x036CbD53842c5426634e7929541eC2318f3dCF7e not trusted for delegate call`)
  })

  it('should succeed if the operation is not a delegatecall', async () => {
    const result = await service.check({ ...request, safeTx: { ...request.safeTx, operation: '0' } })
    expect(result.status).toBe(SimulationResultStatus.success)
  })

  it('should succeed if the operation is delegatecall and the contract is trusted for delegatecall', async () => {
    nock('https://safe-transaction-base-sepolia.safe.global/')
      .get(`/api/v1/contracts/${request.safeTx.to}/`)
      .reply(HttpStatus.OK, makeKnownContractResponse(true))

    const result = await service.check({ ...request, safeTx: { ...request.safeTx, operation: '1' } })
    expect(result.status).toBe(SimulationResultStatus.success)
  })
})
