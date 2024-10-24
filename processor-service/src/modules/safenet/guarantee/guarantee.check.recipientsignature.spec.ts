import { Test, TestingModule } from '@nestjs/testing'
import { ExecTransactionDTO } from '../dto/exectransaction.dto'
import { GuaranteeCheckError } from '../safenet.error'
import { generateAccount } from '../../../libs/test/test.utils'
import { signMessage } from 'viem/accounts'
import { Address, concat, Hex } from 'viem'
import { RecipientSignatureGuaranteeCheck } from './guarantee.check.recipientsignature'

const makeRequest = (address: Address): ExecTransactionDTO => ({
  safe: '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE',
  srcChainId: 11155111,
  destChainId: 84532,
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
        value: '10000000000000000'
      }
    ]
  }
})

describe('RecipientSignatureGuaranteeCheck', () => {
  let service: RecipientSignatureGuaranteeCheck

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [RecipientSignatureGuaranteeCheck]
    }).compile()

    service = module.get<RecipientSignatureGuaranteeCheck>(RecipientSignatureGuaranteeCheck)
  })

  it('should throw an error if the transaction does not have a recipient signature', async () => {
    const { address } = generateAccount()
    const request = makeRequest(address)
    await expect(service.check(request)).rejects.toThrow(GuaranteeCheckError)
  })

  it('should throw an error if the transaction has an invalid recipient signature', async () => {
    const { address } = generateAccount()
    const request = makeRequest(address)

    const recipientSignature = await signMessage({
      message: { raw: request.safeTxHash },
      privateKey: generateAccount().privateKey as Hex // another key
    })

    await expect(
      service.check({
        ...request,
        signatures: concat([request.signatures, recipientSignature])
      })
    ).rejects.toThrow(GuaranteeCheckError)
  })

  it('should succeed if the request is not a transfer', async () => {
    const { address } = generateAccount()
    const request = makeRequest(address)

    const result = await service.check({ ...request, dataDecoded: { method: 'not_a_transfer' } })
    expect(result).toBe(true)
  })

  it('should succeed if the transaction has a valid recipient signature', async () => {
    const { address, privateKey } = generateAccount()
    const request = makeRequest(address)

    const recipientSignature = await signMessage({
      message: { raw: request.safeTxHash },
      privateKey: privateKey as Hex
    })

    const result = await service.check({
      ...request,
      signatures: concat([request.signatures, recipientSignature])
    })

    expect(result).toBe(true)
  })
})
