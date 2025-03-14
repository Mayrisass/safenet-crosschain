import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { hashAttestation } from '../utils/attestation'
import { debits, records, spends } from '../utils/constants'

describe('Attestation Library', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await Attestation.deploy()

    const homeChainId = 1
    const attestationHandler = ethers.hexlify(ethers.randomBytes(20))

    const attestationV1 = {
      chainId: chainId,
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
      ...attestationV1,
      domainSeparator: await attestation.getDomainSeparator(homeChainId, attestationHandler),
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
