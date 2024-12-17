import { createMock } from '@golevelup/ts-jest'
import { Test, TestingModule } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS, generateAccount } from '@safe-global/safenet-nestjs-shared'
import { Hex, Address, zeroAddress } from 'viem'
import { signMessage } from 'viem/accounts'

import { EthereumERC20Service } from '../../../../libs/ethereum/ethereum.erc20.service'
import { TestConfigModule } from '../../../../libs/test/test-config.module'
import { TestDbModule } from '../../../../libs/test/test-db.module'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { SimulationResultStatus } from '../../dto/simulation.dto'
import { RecipientSignatureGuaranteeCheck } from './guarantee.check.recipientsignature'
import { InvalidRecipientSignatureError } from './guarantee.check.recipientsignature.error'
import { RecipientSignatureRequestEntity } from './recipientsignature.request.entity'

const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'

const makeRequest = (address: Address): ExecTransactionDTO => ({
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
          value: address
        },
        {
          name: 'amount',
          type: 'uint256',
          value: '100000000'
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
})

describe('RecipientSignatureGuaranteeCheck', () => {
  let service: RecipientSignatureGuaranteeCheck
  let ethereumERC20Service: EthereumERC20Service
  let module: TestingModule

  beforeEach(async () => {
    module = await Test.createTestingModule({
      imports: [TestConfigModule, TestDbModule, TypeOrmModule.forFeature([RecipientSignatureRequestEntity])],
      providers: [RecipientSignatureGuaranteeCheck]
    })
      .useMocker(createMock)
      .compile()

    service = module.get<RecipientSignatureGuaranteeCheck>(RecipientSignatureGuaranteeCheck)
    ethereumERC20Service = module.get<EthereumERC20Service>(EthereumERC20Service)

    jest.spyOn(ethereumERC20Service, 'getToken').mockImplementation(async ({ token }) => {
      return {
        address: token,
        name: 'USDC',
        symbol: 'USDC',
        decimals: 6
      }
    })
  })

  afterEach(async () => {
    jest.restoreAllMocks()

    // This is needed to close the connection to the database
    await module.close()
  })

  it('should skipped if the request is not a transfer', async () => {
    const { address } = generateAccount()
    const request = makeRequest(address)

    const result = await service.check({
      ...request,
      safeTx: { ...request.safeTx, dataDecoded: { method: 'not_a_transfer' } }
    })
    expect(result.status).toBe(SimulationResultStatus.skipped)
  })

  it('should return pending if the request does not exist ', async () => {
    const { address } = generateAccount()
    const request = makeRequest(address)

    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.pending)
    expect(result.metadata.link).toBeDefined() // TODO: check link

    // Check the request
    const signRequest = await service.getRequest(result.metadata.id)
    expect(signRequest).toMatchObject({
      id: result.metadata.id,
      createdAt: expect.any(Date),
      updatedAt: expect.any(Date),
      safe: request.safe,
      chainId: request.chainId,
      message: request.safeTx.safeTxHash,
      signature: null,
      recipient: address,
      token: 'USDC',
      amount: 100000000n,
      amountFormatted: '100',
      submitUrl: expect.any(String)
    })
  })

  it('should return pending if the request already exists ', async () => {
    const { address } = generateAccount()
    const request = makeRequest(address)

    // first check generate the request
    await service.check(request)

    // second check gets the request from the db
    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.pending)
    expect(result.metadata.link).toBeDefined() // TODO: check link
  })

  it('should return success after the transaction is signed', async () => {
    const { address, privateKey } = generateAccount()
    const request = makeRequest(address)

    // first check generate the request
    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.pending)

    // Sign the request
    const recipientSignature = await signMessage({
      message: { raw: request.safeTx.safeTxHash },
      privateKey: privateKey as Hex
    })

    // Publish the signature
    await service.storeSignature(result.metadata.id, { signature: recipientSignature })

    const result2 = await service.check(request)
    expect(result2.status).toBe(SimulationResultStatus.success)
  })

  it('should throw an error if the signature is invalid', async () => {
    const { address, privateKey } = generateAccount()
    const request = makeRequest(address)

    // first check generate the request
    const result = await service.check(request)
    expect(result.status).toBe(SimulationResultStatus.pending)

    // Sign the request
    const recipientSignature = await signMessage({
      message: { raw: '0x2211' },
      privateKey: privateKey as Hex
    })

    // Publish the signature
    await expect(service.storeSignature(result.metadata.id, { signature: recipientSignature })).rejects.toThrow(
      InvalidRecipientSignatureError
    )
  })
})
