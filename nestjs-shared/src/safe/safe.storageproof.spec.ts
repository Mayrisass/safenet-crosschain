import { calculateStorageProof } from './safe.storageproof'

describe('SafeStorageProof', () => {
  describe('calculateStorageProof', () => {
    it('should calculate a storage proof for a given safe', async () => {
      const expectedProof = '0x4fa29812184cf1a0dde1d20150009b1b5894c5f4d6b1c9591f6b4aa8a9addd68'

      const proof = await calculateStorageProof({
        chainId: 11155111,
        address: '0xaeDe5720cEDF24C476249f0826acB87B839A84B7',
        owners: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'],
        threshold: 1,
        nonce: 1,
        guard: '0x0000000000000000000000000000000000000000',
        fallbackHandler: '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99',
        modules: [],
        singleton: '0x29fcb43b46531bca003ddc8fcb67ffe91900c762',
        version: '1.4.1'
      })
      expect(proof).toBe(expectedProof)
    })
  })
})
