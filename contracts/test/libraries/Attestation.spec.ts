import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { RecordKind, hashAttestation } from '../utils/attestation'

describe('Attestation Library', function () {
  async function fixture() {
    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await Attestation.deploy()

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
      safe: ethers.hexlify(ethers.randomBytes(20)),
      timestamp: 10,
      liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
      safeTxHash: ethers.hexlify(ethers.randomBytes(32)),
      spends: spends,
      debits: debits,
      records: records
    }

    const attestationHeader = {
      domainSeparator: await attestation.getDomainSeparator(homeChainId, attestationHandler),
      entryPoint: attestationV1.entryPoint,
      safe: attestationV1.safe,
      timestamp: attestationV1.timestamp,
      liquidityProvider: attestationV1.liquidityProvider,
      safeTxHash: attestationV1.safeTxHash,
      spendsRoot: await attestation.hashSpends(attestationV1.spends),
      debitsRoot: await attestation.hashDebits(attestationV1.debits),
      recordsRoot: await attestation.hashRecords(attestationV1.records)
    }

    return { attestation, homeChainId, attestationHandler, spends, debits, records, attestationV1, attestationHeader }
  }

  describe('Check EIP712 hash creation', function () {
    it('Attestation hash should be correct', async function () {
      const { attestation, homeChainId, attestationHandler, attestationV1 } = await loadFixture(fixture)

      const attestationHash = await attestation.getAttestationHash(homeChainId, attestationHandler, attestationV1)
      const calculatedAttestationHash = await hashAttestation({ homeChainId, attestationHandler }, attestationV1)

      expect(attestationHash).to.equal(calculatedAttestationHash)
    })

    it('Attestation Header hash should be correct', async function () {
      const { attestation, homeChainId, attestationHandler, attestationV1, attestationHeader } =
        await loadFixture(fixture)

      const attestationHeaderHash = await attestation.getAttestationHeaderHash(attestationHeader)
      const calculatedAttestationHeaderHash = await hashAttestation({ homeChainId, attestationHandler }, attestationV1)

      expect(attestationHeaderHash).to.equal(calculatedAttestationHeaderHash)
    })

    it('Attestation hash should be equal to Attestation Header hash', async function () {
      const { attestation, homeChainId, attestationHandler, attestationV1, attestationHeader } =
        await loadFixture(fixture)

      const attestationHash = await attestation.getAttestationHash(homeChainId, attestationHandler, attestationV1)
      const attestationHeaderHash = await attestation.getAttestationHeaderHash(attestationHeader)

      expect(attestationHash).to.equal(attestationHeaderHash)
    })
  })
})
