import { generateAccount, randomBigInt } from '@safe-global/safenet-nestjs-shared'
import { Hex, numberToHex, padHex } from 'viem'

import { EthereumERC20Service } from './ethereum.erc20.service'

describe('Ethereum ERC20', () => {
  describe('encodeERC20Transfer', () => {
    it('should encode an ERC20 transfer into bytescode', () => {
      const { address: recipient } = generateAccount<Hex>(true)
      const amount = randomBigInt()
      expect(
        EthereumERC20Service.encodeERC20Transfer({
          recipient,
          amount
        })
      ).toBe(`0xa9059cbb` + padHex(recipient).substring(2) + numberToHex(amount, { size: 32 }).substring(2))
    })
  })

  describe('encodeERC20TransferFrom', () => {
    it('should encode an ERC20 transferFrom into bytescode', () => {
      const { address: sender } = generateAccount<Hex>(true)
      const { address: recipient } = generateAccount<Hex>(true)
      const amount = randomBigInt()
      expect(
        EthereumERC20Service.encodeERC20TransferFrom({
          sender,
          recipient,
          amount
        })
      ).toBe(
        `0x23b872dd` +
          padHex(sender).substring(2) +
          padHex(recipient).substring(2) +
          numberToHex(amount, { size: 32 }).substring(2)
      )
    })
  })
})
