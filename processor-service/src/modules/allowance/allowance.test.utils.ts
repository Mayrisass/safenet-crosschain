import { createMock } from '@golevelup/ts-jest'
import { CHAINS, generateAccount, randomBigInt, randomHex, Event } from '@safe-global/safenet-nestjs-shared'
import { Block } from 'viem'
import { erc20Abi } from 'viem'
import { Address, Hash } from 'viem'

export const makeApprovalEvent = ({
  chainId = CHAINS.SEPOLIA,
  blockNumber = randomBigInt(),
  blockTimestamp = randomBigInt(),
  transactionHash = randomHex(),
  token = generateAccount().address,
  owner = generateAccount().address,
  spender = generateAccount().address,
  value = randomBigInt()
}: {
  chainId?: number
  blockNumber?: bigint
  blockTimestamp?: bigint
  transactionHash?: Hash
  token?: Address
  owner?: Address
  spender?: Address
  value?: bigint
}) =>
  createMock<Event<typeof erc20Abi, 'Approval'>>({
    chainId,
    eventName: 'Approval',
    address: token,
    blockNumber,
    block: createMock<Block>({
      number: blockNumber,
      timestamp: blockTimestamp
    }),
    transactionHash,
    args: {
      owner,
      spender,
      value
    }
  })
