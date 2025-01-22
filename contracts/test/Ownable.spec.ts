import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import type { BaseContract } from 'ethers'
import { ethers } from 'hardhat'

import {
  deployAttestationHandler,
  deployEntryPoint,
  deployUserGuaranteesHandler,
  deployGuard,
  deployLocalMessageSender,
  deployProtocolGuarantees
} from '../deploy'

describe('Ownable', function () {
  async function fixture() {
    const [_deployer, owner, other] = await ethers.getSigners()

    const { guard: SafenetGuard } = await deployGuard({ manager: owner })

    const { protocolGuarantees: SafenetProtocolGuarantees } = await deployProtocolGuarantees({
      DAO: owner
    })

    const { userGuaranteesHandler: SafenetUserGuaranteesHandler } = await deployUserGuaranteesHandler({
      manager: owner
    })

    const { attestationHandler: SafenetAttestationHandler } = await deployAttestationHandler({
      manager: owner,
      protocolGuarantees: SafenetProtocolGuarantees,
      userGuaranteesHandler: SafenetUserGuaranteesHandler
    })

    const { entryPoint: SafenetEntryPoint } = await deployEntryPoint({
      ...(await deployLocalMessageSender()),
      relayer: owner,
      attestationHandler: SafenetAttestationHandler
    })

    return {
      owner,
      other,
      SafenetUserGuaranteesHandler,
      SafenetGuard,
      SafenetAttestationHandler,
      SafenetEntryPoint,
      SafenetProtocolGuarantees
    }
  }

  type Fixture = ReturnType<typeof fixture> extends Promise<infer Fixture> ? Fixture : never
  type FixtureContracts = { [K in keyof Fixture]-?: Fixture[K] extends BaseContract ? K : never }[keyof Fixture]

  function suite(contract: FixtureContracts) {
    describe(contract, function () {
      describe('Ownable', function () {
        describe('constructor', function () {
          it('Should initialize manager', async function () {
            const { owner, [contract]: ownable } = await loadFixture(fixture)
            expect(await ownable.owner()).to.equal(owner.address)
          })
        })

        describe('renounceOwnership', function () {
          it('Should renounce ownership of the guard', async function () {
            const { owner, [contract]: ownable } = await loadFixture(fixture)

            await ownable.connect(owner).renounceOwnership()
            expect(await ownable.owner()).to.equal(ethers.ZeroAddress)
          })

          it('Should revert if not called by owner', async function () {
            const { other, [contract]: ownable } = await loadFixture(fixture)

            await expect(ownable.connect(other).renounceOwnership())
              .to.be.revertedWithCustomError(ownable, 'OwnableUnauthorizedAccount')
              .withArgs(other.address)
          })
        })

        describe('transferOwnership', function () {
          it('Should renounce ownership of the guard', async function () {
            const { owner, other, [contract]: ownable } = await loadFixture(fixture)

            await ownable.connect(owner).transferOwnership(other)
            expect(await ownable.owner()).to.equal(other.address)
          })

          it('Should revert if not called by owner', async function () {
            const { other, [contract]: ownable } = await loadFixture(fixture)

            await expect(ownable.connect(other).transferOwnership(other))
              .to.be.revertedWithCustomError(ownable, 'OwnableUnauthorizedAccount')
              .withArgs(other.address)
          })
        })
      })
    })
  }

  suite('SafenetUserGuaranteesHandler')
  suite('SafenetGuard')
  suite('SafenetAttestationHandler')
  suite('SafenetEntryPoint')
  suite('SafenetProtocolGuarantees')
})
