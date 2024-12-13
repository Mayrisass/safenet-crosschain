import { loadFixture, impersonateAccount, setBalance } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployAttestationHandler, deployEntryPoint, deployLocalMessageSender } from '../deploy'

describe('SafenetAttestationHandler', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, manager, other] = await ethers.getSigners()

    const { attestationHandler } = await deployAttestationHandler({ manager })
    const { messageSender } = await deployLocalMessageSender()
    const { entryPoint } = await deployEntryPoint({ attestationHandler, messageSender })

    const messageSenderAddress = await messageSender.getAddress()
    await impersonateAccount(messageSenderAddress)
    await setBalance(messageSenderAddress, ethers.parseEther('100'))
    const messageSenderImpersonator = await ethers.getSigner(messageSenderAddress)

    return {
      chainId,
      manager,
      other,
      attestationHandler,
      messageSender,
      messageSenderImpersonator,
      entryPoint
    }
  }

  describe('trustMessageChannel', function () {
    it('Should trust a message channel', async function () {
      const { chainId, manager, attestationHandler, messageSender, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      expect(await attestationHandler.messageChannels(chainId, entryPoint)).to.equal(await messageSender.getAddress())
    })

    it('Should emit an event', async function () {
      const { chainId, manager, attestationHandler, messageSender, entryPoint } = await loadFixture(fixture)

      await expect(attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender))
        .to.emit(attestationHandler, 'MessageChannelTrusted')
        .withArgs(chainId, await entryPoint.getAddress(), await messageSender.getAddress())
    })

    it('Should disable a message channel', async function () {
      const { chainId, manager, attestationHandler, messageSender, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)

      await expect(attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, ethers.ZeroAddress))
        .to.emit(attestationHandler, 'MessageChannelTrusted')
        .withArgs(chainId, await entryPoint.getAddress(), ethers.ZeroAddress)
      expect(await attestationHandler.messageChannels(chainId, entryPoint)).to.equal(ethers.ZeroAddress)
    })

    it('Should revert if the caller is not the manager', async function () {
      const { chainId, other, attestationHandler, messageSender, entryPoint } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).trustMessageChannel(chainId, entryPoint, messageSender))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('receiveMessage', function () {
    it('Should receive and record an attestation', async function () {
      const { chainId, manager, attestationHandler, messageSender, messageSenderImpersonator, entryPoint } =
        await loadFixture(fixture)

      const attestationHash = ethers.id('attestation')
      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await attestationHandler.connect(messageSenderImpersonator).receiveMessage(chainId, entryPoint, attestationHash)
      expect(await attestationHandler.attestations(attestationHash)).to.be.true
    })

    it('Should emit an event', async function () {
      const { chainId, manager, attestationHandler, messageSender, messageSenderImpersonator, entryPoint } =
        await loadFixture(fixture)

      const attestationHash = ethers.id('attestation')
      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await expect(
        attestationHandler.connect(messageSenderImpersonator).receiveMessage(chainId, entryPoint, attestationHash)
      )
        .to.emit(attestationHandler, 'SafenetAttestationRecorded')
        .withArgs(attestationHash)
    })

    it('Should revert if called by an untrusted entry point and chain', async function () {
      const { chainId, manager, other, attestationHandler, messageSender, messageSenderImpersonator, entryPoint } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await expect(
        attestationHandler.connect(messageSenderImpersonator).receiveMessage(chainId + 1n, entryPoint, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(attestationHandler, 'UntrustedMessage')
      await expect(
        attestationHandler.connect(messageSenderImpersonator).receiveMessage(chainId, other, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(attestationHandler, 'UntrustedMessage')
    })

    it('Should revert if called by an untrusted message channel', async function () {
      const { chainId, manager, other, attestationHandler, messageSender, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await expect(
        attestationHandler.connect(other).receiveMessage(chainId, entryPoint, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(attestationHandler, 'UntrustedMessage')
    })
  })
})
