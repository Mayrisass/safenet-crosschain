import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { RecordKind, hashAttestation } from './utils/attestation'

describe('Guard', function () {
  async function fixture() {
    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await Attestation.deploy()

    return { attestation }
  }

  describe('Check EIP712 hash creation', function () {
    it('Attestation hash should be correct', async function () {
      const { attestation } = await loadFixture(fixture)

      const homeChainId = 1
      const attestationHandler = ethers.hexlify(ethers.randomBytes(20))

      const spends = [
        {
          token: ethers.hexlify(ethers.randomBytes(20)),
          amount: ethers.parseEther('1')
        },
        {
          token: ethers.hexlify(ethers.randomBytes(20)),
          amount: ethers.parseEther('1')
        }
      ]

      const debits = [
        {
          chainId: 1,
          safe: ethers.hexlify(ethers.randomBytes(20)),
          token: ethers.hexlify(ethers.randomBytes(20)),
          amount: ethers.parseEther('1'),
          feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
          feeAmount: ethers.parseEther('1')
        },
        {
          chainId: 2,
          safe: ethers.hexlify(ethers.randomBytes(20)),
          token: ethers.hexlify(ethers.randomBytes(20)),
          amount: ethers.parseEther('1'),
          feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
          feeAmount: ethers.parseEther('1')
        }
      ]

      const records = [
        {
          kind: RecordKind.PRE,
          recorder: ethers.hexlify(ethers.randomBytes(20)),
          data: ethers.hexlify(ethers.randomBytes(32))
        },
        {
          kind: RecordKind.POST,
          recorder: ethers.hexlify(ethers.randomBytes(20)),
          data: ethers.hexlify(ethers.randomBytes(32))
        }
      ]

      const attestationV1 = {
        entryPoint: ethers.hexlify(ethers.randomBytes(20)),
        timestamp: 10,
        safeTxHash: ethers.hexlify(ethers.randomBytes(32)),
        spends: spends,
        debits: debits,
        records: records
      }

      const attestationHash = await attestation.getAttestationHash(homeChainId, attestationHandler, attestationV1)
      const calculatedAttestationHash = await hashAttestation({ homeChainId, attestationHandler }, attestationV1)

      expect(attestationHash).to.equal(calculatedAttestationHash)
    })
  })
})
