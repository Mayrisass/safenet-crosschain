import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import type { BaseContract } from 'ethers'
import { ethers } from 'hardhat'

import { deployEntryPoint, deployGuaranteeEngine, deployGuard } from '../deploy'

describe('Ownable', function () {
  async function fixture() {
    const [_deployer, owner, other] = await ethers.getSigners()

    const { guaranteeEngine: SafenetGuaranteeEngine } = await deployGuaranteeEngine({
      manager: owner.address
    })
    const { guard: SafenetGuard } = await deployGuard({
      manager: owner.address
    })
    const oneAddress = `0x${'00'.repeat(19)}01`
    const { entryPoint: SafenetEntryPoint } = await deployEntryPoint({
      relayer: owner.address,
      attestationHandler: oneAddress,
      homeChainId: 1,
      messenger: oneAddress
    })

    return { owner, other, SafenetGuaranteeEngine, SafenetGuard, SafenetEntryPoint }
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

  suite('SafenetGuaranteeEngine')
  suite('SafenetGuard')
})
