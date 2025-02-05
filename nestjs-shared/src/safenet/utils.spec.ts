import { hashDebit, hashSettlement } from './utils'

describe('persistence util', () => {
  /**
   *  Values taken from example output of Settlement unit tests of the contracts.
   */
  it('should compute the correct settlement hash', () => {
    const settlementHash = hashSettlement({
      chainId: 2,
      settlementEngineAddress: '0x2f0e1f5728dd1c7982ea95c832e60047af609b98',
      settlement: {
        attestationHash: '0xbddfc1130f5cb63f2f98e8f5243ad451b1fb779db70bd4729efb6bc6ca3b66f2',
        attestationTimestamp: 8660786072183758443480017493021190213062547549002581730354031563710372003229n,
        debitIndex: 10124211174398191701n,
        debit: {
          chainId: 1,
          amount: 65904526711139292202970085946886715464116488992700574624867834881372404427137n,
          feeAmount: 91247728094639018102407725763322779103448833048044996856209345478813201018395n,
          feeBeneficiary: '0xadf5b0a6ed42909fd02a1e07b0ddc7d256abb1d6',
          index: 0,
          safe: '0x1b63513751bf2f6ad742c6787940367d75a35bbc',
          token: '0x41fcbf4953f70f82c26c342f86c08bd83f99f8cf'
        },
        liquidityProvider: '0xf87ef09301fcafead4785585729b02399ee6a5bf'
      }
    })

    expect(settlementHash).toEqual('0x49edbeab85b0e543dd6d1d3f3da43bfb20a855630a6f35673e0a88d53228985d')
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
