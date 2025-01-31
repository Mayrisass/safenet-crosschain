import { padHex } from 'viem'

import { generateOverrides } from './simulation.util'

describe('simulation.util', () => {
  it('should compute storage slot for approvedHashes correctly', () => {
    const overrides = generateOverrides({
      approvedHashes: [
        {
          owner: '0x5F13029500ad7059D1107dEe9b49A88f5A214885',
          safeTxHash: '0x13eef4e6bf4682fa921df17e65eb05ea8ada6c42d8f7e84a8e095c996229fc4a'
        }
      ]
    })

    const overrideEntries = Object.entries(overrides)
    expect(overrideEntries).toHaveLength(1)
    // The storage value is taken from the state changes of a test transaction which approved an hash
    expect(overrideEntries[0]).toEqual([
      '0xbd97f0d02cfed6d7a6f81e898f09c2867a7dad904e4b59396807ab4cdd467006',
      padHex('0x1')
    ])
  })
})
