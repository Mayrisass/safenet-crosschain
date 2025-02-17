import { createMock } from '@golevelup/ts-jest'
import { generateAccount, randomHex, Event, SettlementEngineAbi } from '@safe-global/safenet-nestjs-shared'
import { Address, Block, Hash } from 'viem'

export const makeSettlementInitEvent = ({
  chainId,
  settlementEngineAddress = generateAccount().address,
  settlementHash = randomHex({ size: 32 }),
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  settlementEngineAddress?: Address
  settlementHash?: Hash
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementInitiated'>>({
    chainId,
    eventName: 'SettlementInitiated',
    address: settlementEngineAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: {
      settlementHash
    }
  })

export const makeSettlementChallengedEvent = ({
  chainId,
  settlementEngineAddress = generateAccount().address,
  settlementHash = randomHex({ size: 32 }),
  challenger = generateAccount().address,
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  settlementEngineAddress?: Address
  settlementHash?: Hash
  challenger?: Address
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementChallenged'>>({
    chainId,
    eventName: 'SettlementChallenged',
    address: settlementEngineAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: {
      settlementHash,
      challenger
    }
  })

export const makeSettlementExecutedEvent = ({
  chainId,
  settlementEngineAddress = generateAccount().address,
  settlementHash = randomHex({ size: 32 }),
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  settlementEngineAddress?: Address
  settlementHash?: Hash
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementExecuted'>>({
    chainId,
    eventName: 'SettlementExecuted',
    address: settlementEngineAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: {
      settlementHash
    }
  })

export const makeSettlementProvenEvent = ({
  chainId,
  settlementEngineAddress = generateAccount().address,
  settlementHash = randomHex({ size: 32 }),
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  settlementEngineAddress?: Address
  settlementHash?: Hash
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementProven'>>({
    chainId,
    eventName: 'SettlementProven',
    address: settlementEngineAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: {
      settlementHash
    }
  })

export const makeSettlementInvalidatedEvent = ({
  chainId,
  settlementEngineAddress = generateAccount().address,
  settlementHash = randomHex({ size: 32 }),
  transactionHash = randomHex({ size: 32 }),
  transactionDate = new Date()
}: {
  chainId: number
  settlementEngineAddress?: Address
  settlementHash?: Hash
  transactionHash?: Hash
  transactionDate?: Date
}) =>
  createMock<Event<typeof SettlementEngineAbi, 'SettlementInvalidated'>>({
    chainId,
    eventName: 'SettlementInvalidated',
    address: settlementEngineAddress,
    block: createMock<Block>({ timestamp: BigInt(Math.floor(transactionDate.getTime() / 1000)) }),
    transactionHash: transactionHash,
    args: {
      settlementHash
    }
  })
