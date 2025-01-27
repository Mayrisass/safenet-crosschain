import { createMock } from '@golevelup/ts-jest'
import { CHAINS, Event } from '@safe-global/safenet-nestjs-shared'
import { zeroAddress, Block, padHex, Hex, Address } from 'viem'

import { GuaranteeEngineAbi } from './account.service'

export const makeGuaranteeInstalledEvent = (senderAddress: Address, guaranteeAddress: Address, blockTime: bigint) =>
  ({
    chainId: CHAINS.SEPOLIA,
    eventName: 'GuaranteeInstalled',
    address: zeroAddress, //guaranteeEngineeAddress,
    blockHash: '0x2375f55aa3ecebc275d5d631e8d100818b4f5a1659437290edc97aa550b6d2ee',
    blockNumber: 5338747n,
    block: createMock<Block>({ timestamp: blockTime }),
    data: '0x',
    logIndex: 65,
    removed: false,
    topics: [padHex(senderAddress as Hex, { size: 32 }), padHex(guaranteeAddress as Hex, { size: 32 })],
    transactionHash: '0x21b6e8a4a8a9e48063a07808dbe358ab3af36df77556f075bede5ace107448b5',
    transactionIndex: 50,
    args: {
      account: senderAddress,
      guarantee: guaranteeAddress
    }
  }) as Event<typeof GuaranteeEngineAbi, 'GuaranteeInstalled'>
