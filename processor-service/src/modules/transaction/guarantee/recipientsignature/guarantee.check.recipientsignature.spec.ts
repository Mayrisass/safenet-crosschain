import { createMock } from '@golevelup/ts-jest'
import { Test, TestingModule } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { generateAccount } from '@safe-global/safenet-nestjs-shared'
import { Hex, Address } from 'viem'
import { signMessage } from 'viem/accounts'

import { EthereumERC20Service } from '../../../../libs/ethereum/ethereum.erc20.service'
import { TestConfigModule } from '../../../../libs/test/test-config.module'
import { TestDbModule } from '../../../../libs/test/test-db.module'
import { ExecTransactionDTO } from '../../dto/exectransaction.dto'
import { SimulationResultStatus } from '../../dto/simulation.dto'
import { RecipientSignatureGuaranteeCheck } from './guarantee.check.recipientsignature'
import { InvalidRecipientSignatureError } from './guarantee.check.recipientsignature.error'
import { RecipientSignatureRequestEntity } from './recipientsignature.request.entity'

const makeRequest = (address: Address): ExecTransactionDTO => ({
  safe: '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE',
  chainId: 84532,
  safeTxHash: '0x8039657f8fb0de3352e2dfa0073f942a9baa61ef61e90e2b1bfc0f87c8ed0d65',
  to: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
  value: 0n,
  data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
  operation: '0',
  safeTxGas: 0n,
  baseGas: 0n,
  gasPrice: 0n,
  gasToken: '0x0000000000000000000000000000000000000000',
  refundReceiver: '0x0000000000000000000000000000000000000000',
  signatures:
    '0x0cc173554427673b68d9f25ee3c1460cb87057eb26cfa7f067e70f639b4f5fe20eeff7ac019be3ec4d1d9f53730a96a20856a95b7570e3d023391e0f85d11dd41b',
  fundsRequested: {
    token: 'USDC',
    amount: 10000n
  },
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
  },
  fundsSources: []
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

    const result = await service.check({ ...request, dataDecoded: { method: 'not_a_transfer' } })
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
      message: request.safeTxHash,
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
      message: { raw: request.safeTxHash },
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
