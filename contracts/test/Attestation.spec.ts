import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deterministicDeployment } from '../deploy/util/create2'

describe('Guard', function () {
  async function fixture() {
    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await deterministicDeployment(Attestation, [])

    return { attestation }
  }

  describe('Check EIP712 hash creation', function () {
    it('Attestation hash should be correct', async function () {
      const { attestation } = await loadFixture(fixture)

      const domain = {
        chainId: 1,
        verifyingContract: ethers.hexlify(ethers.randomBytes(20))
      }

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
          kind: 0,
          recorder: ethers.hexlify(ethers.randomBytes(20)),
          data: ethers.hexlify(ethers.randomBytes(32))
        },
        {
          kind: 1,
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

      const domainSeparator = await attestation.getDomainSeparator(domain.chainId, domain.verifyingContract)
      const attestationHash = await attestation.getAttestationHash(domainSeparator, attestationV1)

      const EIP712_ATTESTATION_TYPE = {
        Attestation: [
          { name: 'entryPoint', type: 'address' },
          { name: 'timestamp', type: 'uint256' },
          { name: 'safeTxHash', type: 'bytes32' },
          { name: 'spends', type: 'Spend[]' },
          { name: 'debits', type: 'Debit[]' },
          { name: 'records', type: 'Record[]' }
        ],
        Spend: [
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint256' }
        ],
        Debit: [
          { name: 'chainId', type: 'uint256' },
          { name: 'safe', type: 'address' },
          { name: 'token', type: 'address' },
          { name: 'amount', type: 'uint256' },
          { name: 'feeBeneficiary', type: 'address' },
          { name: 'feeAmount', type: 'uint256' }
        ],
        Record: [
          { name: 'kind', type: 'uint8' },
          { name: 'recorder', type: 'address' },
          { name: 'data', type: 'bytes' }
        ]
      }

      const calculatedAttestationHash = ethers.TypedDataEncoder.hash(domain, EIP712_ATTESTATION_TYPE, attestationV1)

      expect(attestationHash).to.equal(calculatedAttestationHash)
    })
  })
})
