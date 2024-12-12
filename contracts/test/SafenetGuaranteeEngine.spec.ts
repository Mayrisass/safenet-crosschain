import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployGuaranteeEngine } from '../deploy'

describe('SafenetGuaranteeEngine', function () {
  async function fixture() {
    const [_deployer, manager, account, other] = await ethers.getSigners()

    const {
      guaranteeEngine,
      options: { delay }
    } = await deployGuaranteeEngine({
      manager: manager.address
    })

    const TestGuarantee = await ethers.getContractFactory('TestGuarantee')
    const guarantee = await TestGuarantee.deploy()

    return { manager, account, other, guaranteeEngine, delay, guarantee }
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

  describe('installGuarantee', function () {
    it('Should install a guarantee', async function () {
      const { manager, account, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await guaranteeEngine.connect(account).installGuarantee(guarantee)
      expect(await guaranteeEngine.isGuaranteeInstalled(account, guarantee)).to.be.true
    })

    it('Should emit an event', async function () {
      const { manager, account, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await expect(guaranteeEngine.connect(account).installGuarantee(guarantee))
        .to.emit(guaranteeEngine, 'GuaranteeInstalled')
        .withArgs(account.address, guarantee.target)
    })

    it('Should revert if the guarantee is not registered', async function () {
      const { account, guaranteeEngine, other } = await loadFixture(fixture)
      await expect(guaranteeEngine.connect(account).installGuarantee(other)).to.be.revertedWithCustomError(
        guaranteeEngine,
        'GuaranteeNotRegistered'
      )
    })

    it('Should revert if the guarantee is already installed', async function () {
      const { manager, account, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await guaranteeEngine.connect(account).installGuarantee(guarantee)
      await expect(guaranteeEngine.connect(account).installGuarantee(guarantee)).to.be.revertedWithCustomError(
        guaranteeEngine,
        'GuaranteeAlreadyInstalled'
      )
    })
  })

  describe('uninstallGuarantee', function () {
    it('Should uninstall a guarantee', async function () {
      const { manager, account, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await guaranteeEngine.connect(account).installGuarantee(guarantee)
      expect(await guaranteeEngine.isGuaranteeInstalled(account, guarantee)).to.be.true
      await guaranteeEngine.connect(account).uninstallGuarantee(guarantee)
      expect(await guaranteeEngine.isGuaranteeInstalled(account, guarantee)).to.be.false
    })

    it('Should remove unregistered guarantees', async function () {
      const { manager, account, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await guaranteeEngine.connect(account).installGuarantee(guarantee)
      await guaranteeEngine.connect(manager).unregisterGuarantee(guarantee)
      await time.increase(await guaranteeEngine.delay())
      expect(await guaranteeEngine.isGuaranteeRegistered(guarantee)).to.be.false
      await guaranteeEngine.connect(account).uninstallGuarantee(guarantee)
      expect(await guaranteeEngine.isGuaranteeInstalled(account, guarantee)).to.be.false
    })

    it('Should emit an event', async function () {
      const { manager, account, guaranteeEngine, guarantee } = await loadFixture(fixture)
      await guaranteeEngine.connect(manager).registerGuarantee(guarantee)
      await guaranteeEngine.connect(account).installGuarantee(guarantee)
      await expect(guaranteeEngine.connect(account).uninstallGuarantee(guarantee))
        .to.emit(guaranteeEngine, 'GuaranteeUninstalled')
        .withArgs(account.address, guarantee.target)
    })

    it('Should revert if the guarantee is not installed', async function () {
      const { account, guaranteeEngine, other } = await loadFixture(fixture)
      await expect(guaranteeEngine.connect(account).uninstallGuarantee(other)).to.be.revertedWithCustomError(
        guaranteeEngine,
        'GuaranteeNotInstalled'
      )
    })
  })
})
