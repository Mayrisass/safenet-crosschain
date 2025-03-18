import { createMock } from '@golevelup/ts-jest'
import {
  randomHex,
  CHAINS,
  generateAccount,
  Event,
  randomBigInt,
  EntryPointAbi,
  SettlementEngineAbi
} from '@safe-global/safenet-nestjs-shared'
import { Address, Block, Hash, zeroAddress } from 'viem'

import { RecordKind } from '../../modules/persistence/entity/safenet-transaction-record.entity'

const SPEND_CHAIN = {
  chainId: CHAINS.BASE_SEPOLIA,
  token: '0x036CbD53842c5426634e7929541eC2318f3dCF7e'
}
const DEBIT_CHAIN = {
  chainId: CHAINS.SEPOLIA,
  token: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238'
}

export const makeSafenetAttestationEvent = ({
  chainId = SPEND_CHAIN.chainId,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  safe,
  attestationHash = randomHex(),
  attestationTimestamp = randomBigInt(),
  safeTxHash = randomHex(),
  liquidityProvider = generateAccount().address,
  amountSpend = 10000n,
  amountDebit = 10000n,
  feeAmount = 0n,
  feeBeneficiary = zeroAddress,
  token = SPEND_CHAIN.token
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  safe: Address
  attestationHash?: Hash
  attestationTimestamp?: bigint
  safeTxHash?: Hash
  liquidityProvider?: Address
  amountSpend?: bigint
  amountDebit?: bigint
  token?: Address
  feeAmount?: bigint
  feeBeneficiary?: Address
}) =>
  createMock<Event<typeof EntryPointAbi, 'SafenetAttestation'>>({
    chainId,
    eventName: 'SafenetAttestation',
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: {
      attestationHash,
      attestation: {
        chainId: BigInt(chainId),
        entryPoint: '0x0000000000000000000000000000000000000000',
        timestamp: attestationTimestamp,
        safeTxHash,
        liquidityProvider,
        safe,
        spends: [
          {
            token,
            amount: amountSpend
          }
        ],
        debits: [
          {
            chainId: BigInt(DEBIT_CHAIN.chainId),
            token: DEBIT_CHAIN.token,
            amount: amountDebit,
            safe,
            feeBeneficiary,
            feeAmount
          }
        ],
        records: [
          {
            recorder: generateAccount().address,
            kind: RecordKind.PRE,
            data: randomHex()
          }
        ]
      }
    }
  })

export const makeSettlementInitiatedEvent = ({
  chainId = DEBIT_CHAIN.chainId,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  settlementHash = randomHex()
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  settlementHash?: Hash
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementInitiated'>>({
    chainId,
    eventName: 'SettlementInitiated',
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: {
      settlementHash
    }
  })

export const makeSettlementChallengedEvent = ({
  chainId = DEBIT_CHAIN.chainId,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  settlementHash = randomHex(),
  challenger = generateAccount().address
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  settlementHash?: Hash
  challenger?: Address
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementChallenged'>>({
    chainId,
    eventName: 'SettlementChallenged',
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: { settlementHash, challenger }
  })

export const makeSettlementProvenEvent = ({
  chainId = DEBIT_CHAIN.chainId,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  settlementHash = randomHex()
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  settlementHash?: Hash
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementProven'>>({
    chainId,
    eventName: 'SettlementProven',
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: { settlementHash }
  })

export const makeSettlementExecutedEvent = ({
  chainId = DEBIT_CHAIN.chainId,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  settlementHash = randomHex()
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  settlementHash?: Hash
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementExecuted'>>({
    chainId,
    eventName: 'SettlementExecuted',
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: { settlementHash }
  })

export const makeSettlementInvalidatedEvent = ({
  chainId = DEBIT_CHAIN.chainId,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  settlementHash = randomHex()
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  settlementHash?: Hash
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementInvalidated'>>({
    chainId,
    eventName: 'SettlementInvalidated',
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: { settlementHash }
  })
