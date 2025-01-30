import { loadFixture, impersonateAccount, setBalance, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import {
  deployAttestationHandler,
  deployEntryPoint,
  deployLocalMessageSender,
  deployUserGuaranteesHandler
} from '../deploy'
import { MockContract, TestProtocolGuarantee, TestUserGuarantee } from '../typechain-types'
import { RecordKind } from './utils/attestation'
import { getProtocolChangeStructFromContractOutput } from './utils/attestationHandler'
import { getSettlementStructFromContractOutput } from './utils/settlement'

describe('SafenetAttestationHandler', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, manager, other, safe] = await ethers.getSigners()

    const TestProtocolGuarantee = await ethers.getContractFactory('TestProtocolGuarantee')
    const protocolGuarantees = (await TestProtocolGuarantee.deploy()) as unknown as TestProtocolGuarantee
    const newProtocolGuarantees = (await TestProtocolGuarantee.deploy()) as unknown as TestProtocolGuarantee

    const mockContractFactory = await ethers.getContractFactory('MockContract')
    const mockContract = (await mockContractFactory.deploy()) as unknown as MockContract

    const TestUserGuarantee = await ethers.getContractFactory('TestUserGuarantee')
    const userGuarantee = (await TestUserGuarantee.deploy()) as unknown as TestUserGuarantee

    const { userGuaranteesHandler } = await deployUserGuaranteesHandler({
      manager: manager
    })
    await userGuaranteesHandler.connect(manager).registerGuarantee(userGuarantee)
    await userGuaranteesHandler.connect(safe).installGuarantee(userGuarantee)

    const { userGuaranteesHandler: newUserGuaranteesHandler } = await deployUserGuaranteesHandler({
      manager: manager
    })

    const {
      attestationHandler,
      options: { delay }
    } = await deployAttestationHandler({
      manager: manager,
      protocolGuarantees: protocolGuarantees,
      userGuaranteesHandler: userGuaranteesHandler
    })
    const { messageSender } = await deployLocalMessageSender()
    const { entryPoint } = await deployEntryPoint({ attestationHandler, messageSender })

    const messageSenderAddress = await messageSender.getAddress()
    await impersonateAccount(messageSenderAddress)
    await setBalance(messageSenderAddress, ethers.parseEther('100'))
    const messageSenderImpersonator = await ethers.getSigner(messageSenderAddress)

    const CrossChainMessageSenderFactory = await ethers.getContractFactory('TestMessageSender')
    const crossChainMessageSender = await CrossChainMessageSenderFactory.deploy()
    const settlementChannel = {
      messageSender: await crossChainMessageSender.getAddress(),
      settlementContract: await ethers.resolveAddress(ethers.hexlify(ethers.randomBytes(20)))
    }
    const settlementChannelHash = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ['address', 'address'],
        [settlementChannel.messageSender, settlementChannel.settlementContract]
      )
    )

    const Attestation = await ethers.getContractFactory('TestAttestation')
    const attestation = await Attestation.deploy()

    const SettlementFactory = await ethers.getContractFactory('TestSettlement')
    const settlement = await SettlementFactory.deploy()

    const spends = [
      {
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.parseEther('1')
      },
      {
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.parseEther('1')
      }
    ]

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
      }
    ]

    const records = [
      {
        kind: RecordKind.PRE,
        recorder: ethers.hexlify(ethers.randomBytes(20)),
        data: ethers.hexlify(ethers.randomBytes(32))
      },
      {
        kind: RecordKind.POST,
        recorder: ethers.hexlify(ethers.randomBytes(20)),
        data: ethers.hexlify(ethers.randomBytes(32))
      }
    ]

    const attestationV1 = {
      entryPoint: ethers.hexlify(ethers.randomBytes(20)),
      safe: safe,
      timestamp: await time.latest(),
      safeTxHash: ethers.hexlify(ethers.randomBytes(32)),
      liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
      spends: spends,
      debits: debits,
      records: records
    }

    const attestationHash = await attestation.getAttestationHash(chainId, attestationHandler, attestationV1)

    const attestationHandleV1 = {
      attestationHash: attestationHash,
      safe: safe,
      attestationTimestamp: attestationV1.timestamp
    }

    return {
      chainId,
      manager,
      safe,
      other,
      attestationHandler,
      delay,
      messageSender,
      messageSenderImpersonator,
      entryPoint,
      protocolGuarantees,
      newProtocolGuarantees,
      userGuaranteesHandler,
      newUserGuaranteesHandler,
      userGuarantee,
      settlementChannel,
      settlementChannelHash,
      attestation,
      settlement,
      attestationV1,
      attestationHandleV1,
      mockContract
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

  describe('scheduleAddingSettlementChannel & addSettlementChannel', function () {
    it('Should schedule trusting a settlement channel', async function () {
      const { chainId, manager, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)

      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )
    })

    it('Should emit event after initiatition of trusting a settlement channel', async function () {
      const { chainId, manager, attestationHandler, delay, settlementChannel } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel))
        .to.emit(attestationHandler, 'SettlementChannelUpdateScheduled')
        .withArgs(
          chainId,
          [settlementChannel.messageSender, settlementChannel.settlementContract],
          nextBlockTimestampWithDelay
        )
    })

    it('Should finalize trusting a settlement channel', async function () {
      const { chainId, manager, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageSender).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)

      await time.increase(delay)

      await attestationHandler.addSettlementChannel(chainId, settlementChannel)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(0n)
      expect((await attestationHandler.settlementChannels(chainId)).messageSender).to.equal(
        settlementChannel.messageSender
      )
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(
        settlementChannel.settlementContract
      )
    })

    it('Should emit event after finalizing trusting a settlement channel', async function () {
      const { chainId, manager, attestationHandler, delay, settlementChannel } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      await time.increase(delay)

      await expect(attestationHandler.addSettlementChannel(chainId, settlementChannel))
        .to.emit(attestationHandler, 'SettlementChannelAdded')
        .withArgs(chainId, [settlementChannel.messageSender, settlementChannel.settlementContract])
    })

    it('Should not finalize trusting a settlement channel before scheduling it', async function () {
      const { chainId, attestationHandler, settlementChannel } = await loadFixture(fixture)

      await expect(attestationHandler.addSettlementChannel(chainId, settlementChannel)).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize trusting a settlement channel before timestamp', async function () {
      const { chainId, manager, attestationHandler, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageSender).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.not.equal(0)

      await expect(attestationHandler.addSettlementChannel(chainId, settlementChannel)).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    // As this is potentially called by the DAO, no revert possibilities are kept
    it('Should be able to call scheduling with same chain id and settlement channel without any effect', async function () {
      const { chainId, manager, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageSender).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )

      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageSender).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )
    })

    it('Should not be possible to trust a settlement channel without manager', async function () {
      const { chainId, other, attestationHandler, settlementChannel } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleAddingSettlementChannel(chainId, settlementChannel))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleProtocolGuaranteesUpdate & updateProtocolGuarantees', function () {
    it('Should initiate updating a protocol guarantee', async function () {
      const { manager, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: ethers.ZeroAddress,
        timestamp: 0n
      })

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should emit event after initiatition of updating a protocol guarantee', async function () {
      const { manager, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees))
        .to.emit(attestationHandler, 'ProtocolGuaranteesUpdateScheduled')
        .withArgs(newProtocolGuarantees, nextBlockTimestampWithDelay)
    })

    it('Should finalize updating a protocol guarantee', async function () {
      const { manager, attestationHandler, delay, protocolGuarantees, newProtocolGuarantees } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      expect(await attestationHandler.protocolGuarantees()).to.equal(protocolGuarantees)

      await time.increase(delay)

      await attestationHandler.updateProtocolGuarantees()
      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: ethers.ZeroAddress,
        timestamp: 0n
      })
      expect(await attestationHandler.protocolGuarantees()).to.equal(newProtocolGuarantees)
    })

    it('Should emit event after finalizing updating a protocol guarantee', async function () {
      const { manager, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      await time.increase(delay)

      await expect(attestationHandler.updateProtocolGuarantees())
        .to.emit(attestationHandler, 'ProtocolGuaranteesUpdated')
        .withArgs(newProtocolGuarantees)
    })

    it('Should be able to overwrite initiating a new protocol guarantee', async function () {
      const { manager, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      const TestProtocolGuarantee = await ethers.getContractFactory('TestProtocolGuarantee')
      const anotherProtocolGuarantees = await TestProtocolGuarantee.deploy()

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(anotherProtocolGuarantees)

      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: await anotherProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    // As this is potentially called by the DAO, the only revert possibility is kept if the new protocol guarantee does not support the interface
    it('Should be able to call scheduling with same protocol guarantee without any effect', async function () {
      const { manager, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolChangeStructFromContractOutput(await attestationHandler.changeProtocolGuarantees())
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should not finalize trusting a settlement channel before scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.updateProtocolGuarantees()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize trusting a settlement channel before timestamp', async function () {
      const { manager, attestationHandler, protocolGuarantees, newProtocolGuarantees } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      expect(await attestationHandler.protocolGuarantees()).to.equal(protocolGuarantees)
      expect(await attestationHandler.changeProtocolGuarantees()).to.not.equal(0)

      await expect(attestationHandler.updateProtocolGuarantees()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a protocol guarantee without interface support', async function () {
      const { manager, attestationHandler, mockContract } = await loadFixture(fixture)
      await mockContract.givenAnyReturnBool(false)

      await expect(
        attestationHandler.connect(manager).scheduleProtocolGuaranteesUpdate(mockContract)
      ).to.be.revertedWithCustomError(attestationHandler, 'GuaranteeDoesNotSupportInterface')
    })

    it('Should not be possible to update a protocol guarantee without manager', async function () {
      const { other, attestationHandler, newProtocolGuarantees } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleUserGuaranteesHandlerUpdate & updateUserGuaranteesHandler', function () {
    it('Should initiate updating a user guarantees handler', async function () {
      const { manager, attestationHandler, newUserGuaranteesHandler } = await loadFixture(fixture)

      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.equal(0n)

      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)

      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.not.equal(0)
    })

    it('Should emit event after initiatition of updating a user guarantees handler', async function () {
      const { manager, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler))
        .to.emit(attestationHandler, 'UserGuaranteesHandlerUpdateScheduled')
        .withArgs(newUserGuaranteesHandler, nextBlockTimestampWithDelay)
    })

    it('Should finalize updating a user guarantees handler', async function () {
      const { manager, attestationHandler, delay, userGuaranteesHandler, newUserGuaranteesHandler } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(userGuaranteesHandler)

      await time.increase(delay)

      await attestationHandler.updateUserGuaranteesHandler(newUserGuaranteesHandler)
      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.equal(0n)
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(newUserGuaranteesHandler)
    })

    it('Should emit event after finalizing updating a user guarantees handler', async function () {
      const { manager, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      await time.increase(delay)

      await expect(attestationHandler.updateUserGuaranteesHandler(newUserGuaranteesHandler))
        .to.emit(attestationHandler, 'UserGuaranteesHandlerUpdated')
        .withArgs(newUserGuaranteesHandler)
    })

    // As this is potentially called by the DAO, the only revert possibility is kept if the user guarantees handler is a zero address
    it('Should be able to call scheduling with same user guarantees handler without any effect', async function () {
      const { manager, attestationHandler, delay, userGuaranteesHandler, newUserGuaranteesHandler } =
        await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)

      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.equal(
        nextBlockTimestampWithDelay
      )
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(userGuaranteesHandler)
    })

    it('Should not finalize trusting a settlement channel without scheduling it', async function () {
      const { attestationHandler, newUserGuaranteesHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.updateUserGuaranteesHandler(newUserGuaranteesHandler)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateNotScheduled')
    })

    it('Should not finalize trusting a settlement channel before timestamp', async function () {
      const { manager, attestationHandler, userGuaranteesHandler, newUserGuaranteesHandler } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(userGuaranteesHandler)
      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.not.equal(0)

      await expect(
        attestationHandler.updateUserGuaranteesHandler(newUserGuaranteesHandler)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateNotReadyYet')
    })

    it('Should not be possible to update a user guarantees handler as a zero address', async function () {
      const { manager, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidUserGuaranteesHandler')
    })

    it('Should not be possible to update a user guarantees handler without manager', async function () {
      const { other, attestationHandler, newUserGuaranteesHandler } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler))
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
      expect(await attestationHandler.attestationRecorded(attestationHash)).to.be.true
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

  describe('bridgeVerificationReceipt', function () {
    it('Should bridge a verification receipt correctly', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageSender,
        messageSenderImpersonator,
        entryPoint,
        protocolGuarantees,
        userGuaranteesHandler,
        userGuarantee,
        attestation,
        settlement,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      const CrossChainMessageSenderFactory = await ethers.getContractFactory('TestMessageSender')
      const crossChainMessageSender1 = await CrossChainMessageSenderFactory.deploy()
      await crossChainMessageSender1.setChainId(attestationV1.debits[0].chainId)
      const settlementChannel1 = {
        messageSender: await crossChainMessageSender1.getAddress(),
        settlementContract: await ethers.resolveAddress(ethers.hexlify(ethers.randomBytes(20)))
      }

      const crossChainMessageSender2 = await CrossChainMessageSenderFactory.deploy()
      await crossChainMessageSender2.setChainId(attestationV1.debits[1].chainId)
      const settlementChannel2 = {
        messageSender: await crossChainMessageSender2.getAddress(),
        settlementContract: await ethers.resolveAddress(ethers.hexlify(ethers.randomBytes(20)))
      }

      const homeChainDomainSeparator = await attestation.getDomainSeparator(chainId, attestationHandler)

      const settlement1 = getSettlementStructFromContractOutput(
        await settlement.getSettlementFromAttestation(homeChainDomainSeparator, attestationV1, 0)
      )

      const settlementHash1 = await settlement.getSettlementHash(
        attestationV1.debits[0].chainId,
        settlementChannel1.settlementContract,
        settlement1
      )

      const settlement2 = getSettlementStructFromContractOutput(
        await settlement.getSettlementFromAttestation(homeChainDomainSeparator, attestationV1, 1)
      )
      const settlementHash2 = await settlement.getSettlementHash(
        attestationV1.debits[1].chainId,
        settlementChannel2.settlementContract,
        settlement2
      )

      await attestationHandler
        .connect(manager)
        .scheduleAddingSettlementChannel(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler
        .connect(manager)
        .scheduleAddingSettlementChannel(attestationV1.debits[1].chainId, settlementChannel2)
      await time.increase(delay)
      await attestationHandler
        .connect(manager)
        .addSettlementChannel(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler
        .connect(manager)
        .addSettlementChannel(attestationV1.debits[1].chainId, settlementChannel2)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await attestationHandler
        .connect(messageSenderImpersonator)
        .receiveMessage(chainId, entryPoint, attestationHandleV1.attestationHash)

      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))
      await protocolGuarantees.connect(manager).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      await attestationHandler.bridgeVerificationReceipt(attestationV1)
      expect(await crossChainMessageSender1.receivedData(settlementChannel1.settlementContract, 1)).to.equal(
        settlementHash1
      )
      expect(await crossChainMessageSender2.receivedData(settlementChannel2.settlementContract, 1)).to.equal(
        settlementHash2
      )
    })

    it('Should not bridge a verification receipt if attestation from spend chain not received', async function () {
      const { attestationHandler, attestationV1 } = await loadFixture(fixture)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'AttestationNotRecorded'
      )
    })

    it('Should not bridge a verification receipt if protocol guarantee not proven', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        messageSender,
        messageSenderImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await attestationHandler
        .connect(messageSenderImpersonator)
        .receiveMessage(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1))
        .to.be.revertedWithCustomError(attestationHandler, 'ProtocolGuaranteesNotProven')
        .withArgs(protocolGuarantees)
    })

    it('Should bridge a verification receipt correctly', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        messageSender,
        messageSenderImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(manager).trustMessageChannel(chainId, entryPoint, messageSender)
      await attestationHandler
        .connect(messageSenderImpersonator)
        .receiveMessage(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(manager).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'UserGuaranteeNotProven'
      )
    })
  })
})
