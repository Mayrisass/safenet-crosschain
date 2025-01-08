import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { Settlement, TestSettlement } from '../../typechain-types/src/test/TestSettlement'
import { hashAttestation } from '../utils/attestation'
import { getSettlementAsStructOutput, hashSettlement } from '../utils/settlement'

describe('Settlement', function () {
  async function fixture() {
    const Settlement = await ethers.getContractFactory('TestSettlement')
    const settlement = (await Settlement.deploy()) as unknown as TestSettlement

    return { settlement }
  }

  describe('Check EIP712 hash creation', function () {
    it('Settlement hash should be correct', async function () {
      const { settlement } = await loadFixture(fixture)

      const runs = 100

      for (let i = 0; i < runs; i++) {
        const chainId = ethers.hexlify(ethers.randomBytes(32))
        const verifyingContract = ethers.hexlify(ethers.randomBytes(20))
        const settlementStruct: Settlement.V1Struct = {
          attestationHash: ethers.hexlify(ethers.randomBytes(32)),
          attestationTimestamp: ethers.hexlify(ethers.randomBytes(32)),
          debitIndex: ethers.hexlify(ethers.randomBytes(8)),
          debit: {
            chainId: ethers.hexlify(ethers.randomBytes(32)),
            safe: ethers.hexlify(ethers.randomBytes(20)),
            token: ethers.hexlify(ethers.randomBytes(20)),
            amount: ethers.hexlify(ethers.randomBytes(32)),
            feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
            feeAmount: ethers.hexlify(ethers.randomBytes(32))
          }
        }

        const settlementHash = await settlement.getSettlementHash(chainId, verifyingContract, settlementStruct)
        const calculatedSettlementHash = await hashSettlement(chainId, verifyingContract, settlementStruct)

        expect(settlementHash).to.equal(
          calculatedSettlementHash,
          `Incorrect hash: ${JSON.stringify({
            domain: {
              chainId,
              verifyingContract
            },
            settlement: settlementStruct
          })}`
        )
      }
    })
  })

  describe('Mapping function from attestation to settlement', function () {
    it('Returns the correct settlement from an attestation', async function () {
      const { settlement } = await loadFixture(fixture)

      const homeChainId = 1
      const attestationHandler = ethers.hexlify(ethers.randomBytes(20))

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
        },
        {
          chainId: 3,
          safe: ethers.hexlify(ethers.randomBytes(20)),
          token: ethers.hexlify(ethers.randomBytes(20)),
          amount: ethers.parseEther('1'),
          feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
          feeAmount: ethers.parseEther('1')
        }
      ]

      const attestationV1 = {
        entryPoint: ethers.hexlify(ethers.randomBytes(20)),
        timestamp: 10,
        safeTxHash: ethers.hexlify(ethers.randomBytes(32)),
        spends: [],
        debits: debits,
        records: []
      }

      const domainSeparator = await settlement.getDomainSeparator(homeChainId, attestationHandler)
      for (let i = 0; i < debits.length; i++) {
        const settlementFromAttestation = await settlement.getSettlementFromAttestation(
          domainSeparator,
          attestationV1,
          i
        )

        expect(settlementFromAttestation).to.deep.equal(
          getSettlementAsStructOutput(
            await hashAttestation({ homeChainId, attestationHandler }, attestationV1),
            attestationV1.timestamp,
            i,
            debits[i]
          ),
          `Incorrect settlement: ${JSON.stringify({
            domain: {
              chainId: homeChainId,
              verifyingContract: attestationHandler
            },
            attestation: attestationV1,
            debitIndex: i
          })}`
        )
      }
    })
  })
})
