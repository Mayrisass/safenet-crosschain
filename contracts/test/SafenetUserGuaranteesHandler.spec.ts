import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployUserGuaranteesHandler } from '../deploy'
import { Attestation } from '../typechain-types/src/SafenetUserGuaranteesHandler'

describe('SafenetUserGuaranteesHandler', function () {
  async function fixture() {
    const [_deployer, manager, account, other] = await ethers.getSigners()

    const {
      userGuaranteesHandler,
      options: { delay }
    } = await deployUserGuaranteesHandler({
      manager: manager.address
    })

    const TestUserGuarantee = await ethers.getContractFactory('TestUserGuarantee')
    const guarantee = await TestUserGuarantee.deploy()

    const TestMockContract = await ethers.getContractFactory('TestMockContract')
    const mockContract = await TestMockContract.deploy()

    return { manager, account, other, userGuaranteesHandler, delay, guarantee, mockContract }
  }

  describe('constructor', function () {
    it('Should set the delay', async function () {
      const { userGuaranteesHandler, delay } = await loadFixture(fixture)
      expect(await userGuaranteesHandler.delay()).to.equal(delay)
    })
  })

  describe('registerGuarantee', function () {
    it('Should schedule a guarantee for registration', async function () {
      const { manager, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      expect(await userGuaranteesHandler.isGuaranteeRegistered(guarantee)).to.be.false
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)

      expect(await userGuaranteesHandler.isGuaranteeRegistered(guarantee)).to.be.false
      await time.increase(await userGuaranteesHandler.delay())
      expect(await userGuaranteesHandler.isGuaranteeRegistered(guarantee)).to.be.true
    })

    it('Should revert if called by unauthorized account', async function () {
      const { other, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await expect(userGuaranteesHandler.connect(other).registerGuarantee(guarantee))
        .to.be.revertedWithCustomError(userGuaranteesHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })

    it('Should revert if the guarantee does not support the ISafenetGuarantee interface', async function () {
      const { manager, userGuaranteesHandler, mockContract, other } = await loadFixture(fixture)

      // for accounts that are EOAs, the transaction will revert without a reason
      await expect(userGuaranteesHandler.connect(manager).registerGuarantee(other)).to.be.reverted

      // for accounts that are contracts but do not implement ERC165, the transaction will revert without a reason
      await expect(userGuaranteesHandler.connect(manager).registerGuarantee(userGuaranteesHandler)).to.be.reverted

      await mockContract.givenAnyReturnBool(false)
      await expect(
        userGuaranteesHandler.connect(manager).registerGuarantee(mockContract)
      ).to.be.revertedWithCustomError(userGuaranteesHandler, 'GuaranteeDoesNotSupportInterface')
    })
  })

  describe('unregisterGuarantee', function () {
    it('Should schedule a guarantee for unregistration', async function () {
      const { manager, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())

      await userGuaranteesHandler.connect(manager).unregisterGuarantee(guarantee)
      expect(await userGuaranteesHandler.isGuaranteeRegistered(guarantee)).to.be.true
      await time.increase(await userGuaranteesHandler.delay())
      expect(await userGuaranteesHandler.isGuaranteeRegistered(guarantee)).to.be.false
    })

    it('Should revert if guarantee is not registered', async function () {
      const { manager, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await expect(userGuaranteesHandler.connect(manager).unregisterGuarantee(guarantee)).to.be.revertedWithCustomError(
        userGuaranteesHandler,
        'GuaranteeNotRegistered'
      )
    })

    it('Should revert if called by unauthorized account', async function () {
      const { manager, other, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await expect(userGuaranteesHandler.connect(other).unregisterGuarantee(guarantee))
        .to.be.revertedWithCustomError(userGuaranteesHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })

    it('Should emit an event', async function () {
      const { manager, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      const timestamp = await time.latest()
      await expect(userGuaranteesHandler.connect(manager).registerGuarantee(guarantee))
        .to.emit(userGuaranteesHandler, 'GuaranteeRegistered')
        .withArgs(guarantee.target, BigInt(timestamp) + (await userGuaranteesHandler.delay()) + 1n)
    })
  })

  describe('installGuarantee', function () {
    it('Should install a guarantee', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)
      expect(await userGuaranteesHandler.isGuaranteeInstalled(account, guarantee)).to.be.true
    })

    it('Should emit an event', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await expect(userGuaranteesHandler.connect(account).installGuarantee(guarantee))
        .to.emit(userGuaranteesHandler, 'GuaranteeInstalled')
        .withArgs(account.address, guarantee.target)
    })

    it('Should revert if the guarantee is not registered', async function () {
      const { account, userGuaranteesHandler, other } = await loadFixture(fixture)
      await expect(userGuaranteesHandler.connect(account).installGuarantee(other)).to.be.revertedWithCustomError(
        userGuaranteesHandler,
        'GuaranteeNotRegistered'
      )
    })

    it('Should revert if the guarantee is already installed', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)
      await expect(userGuaranteesHandler.connect(account).installGuarantee(guarantee)).to.be.revertedWithCustomError(
        userGuaranteesHandler,
        'GuaranteeAlreadyInstalled'
      )
    })
  })

  describe('uninstallGuarantee', function () {
    it('Should uninstall a guarantee', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)
      expect(await userGuaranteesHandler.isGuaranteeInstalled(account, guarantee)).to.be.true
      await userGuaranteesHandler.connect(account).uninstallGuarantee(guarantee)
      expect(await userGuaranteesHandler.isGuaranteeInstalled(account, guarantee)).to.be.false
    })

    it('Should remove unregistered guarantees', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)
      await userGuaranteesHandler.connect(manager).unregisterGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      expect(await userGuaranteesHandler.isGuaranteeRegistered(guarantee)).to.be.false
      await userGuaranteesHandler.connect(account).uninstallGuarantee(guarantee)
      expect(await userGuaranteesHandler.isGuaranteeInstalled(account, guarantee)).to.be.false
    })

    it('Should emit an event', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)
      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)
      await expect(userGuaranteesHandler.connect(account).uninstallGuarantee(guarantee))
        .to.emit(userGuaranteesHandler, 'GuaranteeUninstalled')
        .withArgs(account.address, guarantee.target)
    })

    it('Should revert if the guarantee is not installed', async function () {
      const { account, userGuaranteesHandler, other } = await loadFixture(fixture)
      await expect(userGuaranteesHandler.connect(account).uninstallGuarantee(other)).to.be.revertedWithCustomError(
        userGuaranteesHandler,
        'GuaranteeNotInstalled'
      )
    })
  })

  describe('proveGuarantee', function () {
    it('Should prove a guarantee', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      await userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      expect(await userGuaranteesHandler.isGuaranteeProven(attestation, guarantee)).to.be.true
    })

    it('Should emit an event', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }
      const encodedAttestation = ethers.AbiCoder.defaultAbiCoder().encode(
        ['tuple(bytes32 attestationHash, address safe, uint256 attestationTimestamp)'],
        [attestation]
      )

      await expect(
        userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      )
        .to.emit(userGuaranteesHandler, 'GuaranteeProven')
        .withArgs(encodedAttestation, guarantee.target)
    })

    it('Should revert if the guarantee is not installed', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      await expect(
        userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      ).to.be.revertedWithCustomError(userGuaranteesHandler, 'GuaranteeNotInstalled')
    })

    it('Should revert if the guarantee is already proven', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      await userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      await expect(
        userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      ).to.be.revertedWithCustomError(userGuaranteesHandler, 'GuaranteeAlreadyProven')
    })

    it('Should revert if the guarantee reverts', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      await expect(
        userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.randomBytes(32))
      ).to.be.revertedWithCustomError(guarantee, 'InvalidProof')
    })
  })

  describe('isGuaranteeProven', function () {
    it('Should return true if a guarantee is proven', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      await userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      expect(await userGuaranteesHandler.isGuaranteeProven(attestation, guarantee)).to.be.true
    })

    it('Should return false if a guarantee is not proven', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      expect(await userGuaranteesHandler.isGuaranteeProven(attestation, guarantee)).to.be.false
    })
  })

  describe('isAttestationProvenNow', function () {
    it('Should return true if an attestation is valid', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      await userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))
      expect(await userGuaranteesHandler.isAttestationProvenNow(attestation)).to.be.true
    })

    it('Should return false if at least one guarantee has not been proven', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }

      expect(await userGuaranteesHandler.isAttestationProvenNow(attestation)).to.be.false
    })

    it('Should return false if users configuration was changed', async function () {
      const { manager, account, userGuaranteesHandler, guarantee } = await loadFixture(fixture)

      await userGuaranteesHandler.connect(manager).registerGuarantee(guarantee)
      await time.increase(await userGuaranteesHandler.delay())
      await userGuaranteesHandler.connect(account).installGuarantee(guarantee)

      const attestation: Attestation.HandleStruct = {
        attestationHash: ethers.randomBytes(32),
        safe: account.address,
        attestationTimestamp: await time.latest()
      }
      await userGuaranteesHandler.connect(account).proveGuarantee(attestation, guarantee, ethers.toUtf8Bytes('PROOF'))

      expect(await userGuaranteesHandler.isAttestationProvenNow(attestation)).to.be.true

      await userGuaranteesHandler.connect(account).uninstallGuarantee(guarantee)

      expect(await userGuaranteesHandler.isAttestationProvenNow(attestation)).to.be.false
    })
  })
})
