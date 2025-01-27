import { hashDebit, hashSettlement } from './utils'

describe('persistence util', () => {
  it('should compute the correct settlement hash', () => {
    const settlementHash = hashSettlement({
      chainId: 11155111,
      settlementEngineAddress: '0x850c9cec493a46aaefbe36a8c2db6729d8c99a30',
      settlement: {
        attestationHash: '0xa7e3105791d4acfb991cbc4630ddb2b6bc5793423073faab8ce3b12324db125b',
        attestationTimestamp: 1737557412n,
        debitIndex: 0n,
        debit: {
          chainId: 11155111,
          amount: 10000000n,
          feeAmount: 0n,
          feeBeneficiary: '0x0000000000000000000000000000000000000000',
          index: 0,
          safe: '0xE2b37d418C029DFe7FE79718c9f4Ed3d39A10707',
          token: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238'
        }
      }
    })

    expect(settlementHash).toEqual('0xd352603f96408201e096a079fe5050454abcfa6c49acec6f8bd40d767d800740')
  })

  it('should compute the correct debit hash', () => {
    /**
     * Example debit with hash from contract unit tests:
     * Debit:
     * {"chainId":"31337","safe":"0x390D5874f22DeAD8570b6f485184e941b2f3c82e","token":"0x6bd0d64c0d204504e44f1694ceeb47b479e07e98","amount":"0x27b643bed73ea94552cd5088a3ceeb3d739d85dc1898e8a15de1a133ee91f3f4","feeBeneficiary":"0x8b1f1dcb1b5c12e3ff66baee3b879879fad56614","feeAmount":"0x00d591a0b2e9709dc36922b8c891e2b14db4ad9b7afe36b9aa8ccbe034c13897"}
     * Root Hash:
     * 0x5bc047296341ebfa7dc6f103636d38aec1b372259005fc9164fcaf1d5f921dc9
     */

    const debitHash = hashDebit({
      chainId: 31337,
      safe: '0x390D5874f22DeAD8570b6f485184e941b2f3c82e',
      amount: BigInt('0x27b643bed73ea94552cd5088a3ceeb3d739d85dc1898e8a15de1a133ee91f3f4'),
      feeBeneficiary: '0x8b1f1dcb1b5c12e3ff66baee3b879879fad56614',
      feeAmount: BigInt('0x00d591a0b2e9709dc36922b8c891e2b14db4ad9b7afe36b9aa8ccbe034c13897'),
      token: '0x6bd0d64c0d204504e44f1694ceeb47b479e07e98',
      index: 0
    })

    expect(debitHash).toEqual('0x5bc047296341ebfa7dc6f103636d38aec1b372259005fc9164fcaf1d5f921dc9')
  })
})
