import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployGuard } from '../deploy'

describe('Guard', function () {
  async function fixture() {
    const [_deployer, manager, other, processor] = await ethers.getSigners()

    const { guard } = await deployGuard({
      manager: manager.address
    })

    return { manager, other, processor, guard }
  }

  describe('ProcessorManager', function () {
    describe('approveProcessor', function () {
      it('Should approve a processor', async function () {
        const { manager, processor, guard } = await loadFixture(fixture)
        expect(await guard.processors(processor)).to.equal(0)

        const timestamp = (await time.latest()) + 0x5afe
        await time.setNextBlockTimestamp(timestamp)
        await expect(guard.connect(manager).approveProcessor(processor))
          .to.emit(guard, 'ApproveProcessor')
          .withArgs(processor.address, timestamp)

        expect(await guard.processors(processor)).to.equal(timestamp)
      })

      it('Should revert if a not called by the manager', async function () {
        const { other, processor, guard } = await loadFixture(fixture)
        await expect(guard.connect(other).approveProcessor(processor))
          .to.be.revertedWithCustomError(guard, 'OwnableUnauthorizedAccount')
          .withArgs(other.address)
      })
    })

    describe('revokeProcessor', function () {
      it('Should revoke a processor', async function () {
        const { manager, processor, guard } = await loadFixture(fixture)

        await guard.connect(manager).approveProcessor(processor)
        await expect(guard.connect(manager).revokeProcessor(processor))
          .to.emit(guard, 'RevokeProcessor')
          .withArgs(processor.address)

        expect(await guard.processors(processor)).to.equal(0)
      })

      it('Should revert if a not called by the manager', async function () {
        const { other, processor, guard } = await loadFixture(fixture)
        await expect(guard.connect(other).revokeProcessor(processor))
          .to.be.revertedWithCustomError(guard, 'OwnableUnauthorizedAccount')
          .withArgs(other.address)
      })
    })

    describe('checkProcessor', function () {
      it('Should succeed if a processor is not approved', async function () {
        const { manager, processor, guard } = await loadFixture(fixture)

        await guard.connect(manager).approveProcessor(processor)
        await expect(guard.checkProcessor(processor)).to.not.be.reverted
      })

      it('Should revert if a processor is not approved', async function () {
        const { processor, guard } = await loadFixture(fixture)

        await expect(guard.checkProcessor(processor))
          .to.be.revertedWithCustomError(guard, 'InvalidProcessor')
          .withArgs(processor.address)
      })
    })
  })
})
