import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployGuaranteeEngine } from '../deploy'

describe('SafenetGuaranteeEngine', function () {
  async function fixture() {
    const [_deployer, manager, other] = await ethers.getSigners()

    const {
      guaranteeEngine,
      options: { delay }
    } = await deployGuaranteeEngine({
      manager: manager.address
    })

    const TestGuarantee = await ethers.getContractFactory('TestGuarantee')
    const guarantee = await TestGuarantee.deploy()

    return { manager, other, guaranteeEngine, delay, guarantee }
  }

  describe('constructor', function () {
    it('Should set the delay', async function () {
      const { guaranteeEngine, delay } = await loadFixture(fixture)
      expect(await guaranteeEngine.delay()).to.equal(delay)
    })
  })

  describe('registerGuarantee', function () {
    it('Should register a guarantee immediately', async function () {
      const { manager, guaranteeEngine, guarantee } = await loadFixture(fixture)
      expect(await guaranteeEngine.isGuaranteeRegistered(guarantee)).to.be.false
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      expect(await guaranteeEngine.isGuaranteeRegistered(guarantee)).to.be.true
    })

    it('Should revert if called by unauthorized account', async function () {
      const { other, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await expect(guaranteeEngine.connect(other).registerGuarantee(guarantee))
        .to.be.revertedWithCustomError(guaranteeEngine, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('unregisterGuarantee', function () {
    it('Should schedule a guarantee for unregistration', async function () {
      const { manager, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await guaranteeEngine.connect(manager).unregisterGuarantee(guarantee)
      expect(await guaranteeEngine.isGuaranteeRegistered(guarantee)).to.be.true
      await time.increase(await guaranteeEngine.delay())
      expect(await guaranteeEngine.isGuaranteeRegistered(guarantee)).to.be.false
    })

    it('Should revert if guarantee is not registered', async function () {
      const { manager, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await expect(guaranteeEngine.connect(manager).unregisterGuarantee(guarantee)).to.be.revertedWithCustomError(
        guaranteeEngine,
        'GuaranteeNotRegistered'
      )
    })

    it('Should revert if called by unauthorized account', async function () {
      const { manager, other, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await expect(guaranteeEngine.connect(other).unregisterGuarantee(guarantee))
        .to.be.revertedWithCustomError(guaranteeEngine, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })
})
