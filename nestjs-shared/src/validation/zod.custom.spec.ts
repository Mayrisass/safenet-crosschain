import { getAddress, zeroAddress } from 'viem'

import { zc } from './zod.custom'

const ADDRESS = '0x08af3dcb58e47ec8db189cbc564f15cd9e1e9cab'
const HASH = '0x8f3271b46c953267c7de5ab140f79af4d7711e3e9d7a99136b78de2ee2036610'

describe('ZodCustom', () => {
  describe('address', () => {
    it('should parse an Ethereum address properly', () => {
      expect(zc.address().parse(zeroAddress)).toBe(zeroAddress)
      expect(zc.address().parse(ADDRESS)).toBe(getAddress(ADDRESS)) // Convert to checksum address
    })

    it('should fail with an invalid address', () => {
      expect(() => zc.address().parse('invalid')).toThrow()
      expect(() => zc.address().parse('0x1122')).toThrow()
    })
  })

  describe('hex', () => {
    it('should parse an hexadecimal string', () => {
      expect(zc.hex().parse('0x')).toBe('0x')
      expect(zc.hex().parse('0xaacc')).toBe('0xaacc')
    })

    it('should fail with an invalid hexadecimal string', () => {
      expect(() => zc.hex().parse('invalid')).toThrow()
      expect(() => zc.hex().parse('0xZZZ')).toThrow()
    })
  })

  describe('hash', () => {
    it('should parse an hash', () => {
      expect(zc.hash().parse(HASH)).toBe(HASH)
    })

    it('should fail with an invalid hash', () => {
      expect(() => zc.hash().parse('invalid')).toThrow()
      expect(() => zc.hash().parse('0xZZZ')).toThrow()
      expect(() => zc.hash().parse('0x1122')).toThrow()
    })
  })

  describe('allowedNumberValues', () => {
    it('should parse a valid number value', () => {
      expect(zc.allowedNumberValues([1, 2, 3]).parse(1)).toBe(1)
    })

    it('should fail with an invalid value for an array of numbers', () => {
      expect(() => zc.allowedNumberValues([1, 2, 3], 'Invalid Chain ID').parse('invalid')).toThrow('Expected number')
      expect(() => zc.allowedNumberValues([1, 2, 3], 'Invalid Chain ID').parse('999')).toThrow('Invalid Chain ID')
    })
  })

  describe('allowedStringValues', () => {
    it('should parse a valid string value', () => {
      expect(zc.allowedStringValues(['usdc', 'weth', 'usdt']).parse('usdc')).toBe('usdc')
    })

    it('should fail with an invalid value for an array of strings', () => {
      expect(() => zc.allowedStringValues(['usdc', 'weth', 'usdt'], 'Invalid Token').parse('invalid')).toThrow(
        'Invalid Token'
      )
      expect(() => zc.allowedStringValues(['usdc', 'weth', 'usdt'], 'Invalid Token').parse('999')).toThrow(
        'Invalid Token'
      )
    })
  })

  describe('bogint', () => {
    it('should parse a valid bigint', () => {
      expect(zc.bigint().parse('1')).toBe(BigInt(1))
      expect(zc.bigint().parse(1)).toBe(BigInt(1))
      expect(zc.bigint().parse(BigInt(1))).toBe(BigInt(1))
    })

    it('should fail with an invalid bigint', () => {
      expect(() => zc.bigint().parse('invalid')).toThrow()
      expect(() => zc.bigint().parse(1.2)).toThrow()
    })
  })
})
