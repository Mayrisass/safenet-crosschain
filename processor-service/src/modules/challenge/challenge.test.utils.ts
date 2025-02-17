import { createMock } from '@golevelup/ts-jest'
import { CHAINS, generateAccount, SafenetProtocolGuaranteesAbi } from '@safe-global/safenet-nestjs-shared'
import { SafenetAttestationHandlerAbi, Event } from '@safe-global/safenet-nestjs-shared'
import { randomHex } from '@safe-global/safenet-nestjs-shared'
import { Block, zeroAddress } from 'viem'
import { Address, Hash } from 'viem'

import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'

export const makeExecTransactionDTO = ({
  chainId = CHAINS.BASE_SEPOLIA,
  safe = generateAccount().address,
  safeTxHash = randomHex({ size: 32 }),
  liquidityProvider = generateAccount().address,
  fulfillmentTxHash = randomHex({ size: 32 }),
  token = 'USDC',
  feeBeneficiary = zeroAddress
}: {
  chainId?: number
  safe?: Address
  safeTxHash?: Hash
  liquidityProvider?: Address
  fulfillmentTxHash?: Hash
  token?: string
  feeBeneficiary?: Address
}): ExecTransactionDTO => ({
  safe,
  chainId,
  liquidityProvider,
  fulfillmentTxHash,
  safeTx: {
    safe,
    chainId,
    safeTxHash,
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
      '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f'
  },
  spends: [
    {
      token,
      amount: 10000n
    }
  ],
  debits: [
    {
      chainId: CHAINS.SEPOLIA,
      amount: 4950n,
      token,
      feeBeneficiary,
      feeAmount: 0n,
      index: 0,
      safe
    }
  ],
  records: []
})

export const makeSafenetAttestationRecorded = ({
  chainId,
  attestationHandlerAddress = generateAccount().address,
  attestationHash = randomHex({ size: 32 }),
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  attestationHandlerAddress?: Address
  attestationHash?: Hash
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SafenetAttestationHandlerAbi, 'SafenetAttestationRecorded'>>({
    chainId,
    eventName: 'SafenetAttestationRecorded',
    address: attestationHandlerAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: { attestationHash }
  })

export const makeProtocolGuaranteeProven = ({
  chainId,
  protocolGuaranteeAddress = generateAccount().address,
  attestationHash = randomHex({ size: 32 }),
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  protocolGuaranteeAddress?: Address
  attestationHash?: Hash
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SafenetProtocolGuaranteesAbi, 'ProtocolGuaranteeProven'>>({
    chainId,
    eventName: 'ProtocolGuaranteeProven',
    address: protocolGuaranteeAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: { attestationHash }
  })
