import { RecordKind } from './safenet.type'
import { hashDebit, hashDebits, hashRecord, hashRecords, hashSettlement, hashSpends } from './utils'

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

  it('should compute multiple debits hash', () => {
    const debitsHash = hashDebits([
      {
        chainId: 1,
        safe: '0xff1c9c14c5db4f0f44a5325725a62523dbeb421d',
        token: '0x59b53514499d2b7e76156914a583732523dcc33c',
        amount: 1000000000000000000n,
        feeBeneficiary: '0xcc244e7ad5a84697f14862a74440a05e9c4960ce',
        feeAmount: 1000000000000000000n,
        index: 0
      },
      {
        chainId: 2,
        safe: '0x80f76068c5e6809123076129cf5e6bc78d4ca09a',
        token: '0x86f64a080761014c11695a507fdf944c4e71d26a',
        amount: 1000000000000000000n,
        feeBeneficiary: '0x7b028a44849e029cb47419b76ff65720069255ad',
        feeAmount: 1000000000000000000n,
        index: 1
      }
    ])

    expect(debitsHash).toEqual('0x8c3d73dabfc7646a2918f2888bcbb61f42494446ed217dc22a8218b53e81721d')
  })

  it('should compute the correct record hash', () => {
    const recordHash = hashRecord({
      kind: RecordKind.PRE,
      recorder: '0x3f89c88f1926e39e1567907490e854c88116f82a',
      data: '0x1c04abeaac3f5f838eab84b04e86af2db1e9247107f9b9c1433d1cf2eb887685'
    })

    expect(recordHash).toEqual('0x173027406275c146dd9428f271be82504c6261c387fd7ae9914011f0405883c9')
  })

  it('should compute multiple records hash', () => {
    const recordsHash = hashRecords([
      {
        kind: RecordKind.PRE,
        recorder: '0x3f89c88f1926e39e1567907490e854c88116f82a',
        data: '0x1c04abeaac3f5f838eab84b04e86af2db1e9247107f9b9c1433d1cf2eb887685'
      },
      {
        kind: RecordKind.POST,
        recorder: '0xcc14d8475fe342355cc430e5533ccd39a9268ec3',
        data: '0x1881e3f444e3ebd4a679ce4991e889d969aed3e884a3df589ac7aa24392f70df'
      }
    ])

    expect(recordsHash).toEqual('0x8ab89bc6fc2519197636f3a2c73b80547ff941b896ea4aa6daf565abe39164da')
  })

  it('should compute the correct spends hash', () => {
    const spendsHash = hashSpends([
      {
        token: '0xb83c27859bc8f736767ce0e5273658f6ebb41f26',
        amount: 1000000000000000000n
      }
    ])

    expect(spendsHash).toEqual('0xc37bba6a9052ba501d54d1f9dd5f919211ab4fdee850db4364b77a7b379ae01e')
  })

  it('should compute multiple spends hash', () => {
    const spendsHash = hashSpends([
      {
        token: '0xb83c27859bc8f736767ce0e5273658f6ebb41f26',
        amount: 1000000000000000000n
      },
      {
        token: '0xdc666a644d41e6be43b01989886d79c767e75a23',
        amount: 1000000000000000000n
      }
    ])

    expect(spendsHash).toEqual('0x47f8e988e17d1f85a1aba3fc834167c50e456c6763d8f022114bdfbbed9ca075')
  })
})
