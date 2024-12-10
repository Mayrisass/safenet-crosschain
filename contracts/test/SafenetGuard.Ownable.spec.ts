import { loadFixture } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployGuard } from '../deploy'

describe('Guard', function () {
  async function fixture() {
    const [_deployer, manager, other] = await ethers.getSigners()

    const { guard } = await deployGuard({
      manager: manager.address
    })

    return { manager, other, guard }
  }

  describe('Ownable', function () {
    describe('initializeManager', function () {
      it('Should initialize manager', async function () {
        const { manager, guard } = await loadFixture(fixture)
        expect(await guard.owner()).to.equal(manager.address)
      })
    })

    describe('renounceOwnership', function () {
      it('Should renounce ownership of the guard', async function () {
        const { manager, guard } = await loadFixture(fixture)

        await guard.connect(manager).renounceOwnership()
        expect(await guard.owner()).to.equal(ethers.ZeroAddress)
      })

      it('Should revert if not called by owner', async function () {
        const { other, guard } = await loadFixture(fixture)

        await expect(guard.connect(other).renounceOwnership())
          .to.be.revertedWithCustomError(guard, 'OwnableUnauthorizedAccount')
          .withArgs(other.address)
      })
    })

    describe('transferOwnership', function () {
      it('Should renounce ownership of the guard', async function () {
        const { manager, other, guard } = await loadFixture(fixture)

        await guard.connect(manager).transferOwnership(other)
        expect(await guard.owner()).to.equal(other.address)
      })

      it('Should revert if not called by owner', async function () {
        const { other, guard } = await loadFixture(fixture)

        await expect(guard.connect(other).transferOwnership(other))
          .to.be.revertedWithCustomError(guard, 'OwnableUnauthorizedAccount')
          .withArgs(other.address)
      })
    })
  })
})
