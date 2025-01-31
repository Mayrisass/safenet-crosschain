import { loadFixture, impersonateAccount, setBalance, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import {
  deployAttestationHandler,
  deployEntryPoint,
  deployLocalMessageReceiver,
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
      manager: manager.address
    })
    await userGuaranteesHandler.connect(manager).registerGuarantee(userGuarantee)
    await userGuaranteesHandler.connect(safe).installGuarantee(userGuarantee)

    const { userGuaranteesHandler: newUserGuaranteesHandler } = await deployUserGuaranteesHandler({
      manager: manager.address
    })

    const { messageSender } = await deployLocalMessageSender({})
    const { messageSender: newMessageSender } = await deployLocalMessageSender({})
    const { messageReceiver } = await deployLocalMessageReceiver({ messageSender: await messageSender.getAddress() })
    const { messageReceiver: newMessageReceiver } = await deployLocalMessageReceiver({
      messageSender: await newMessageSender.getAddress()
    })

    const {
      attestationHandler,
      options: { delay }
    } = await deployAttestationHandler({
      manager: manager.address,
      protocolGuarantees: await protocolGuarantees.getAddress(),
      userGuaranteesHandler: await userGuaranteesHandler.getAddress(),
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })

    const { entryPoint } = await deployEntryPoint({
      attestationHandler: await attestationHandler.getAddress(),
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })

    await attestationHandler.connect(manager).scheduleMessageSenderUpdate(messageSender)
    await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(messageReceiver)
    await time.increase(delay)
    await attestationHandler.updateMessageSender()
    await attestationHandler.updateMessageReceiver()

    const messageReceiverAddress = await messageReceiver.getAddress()
    await impersonateAccount(messageReceiverAddress)
    await setBalance(messageReceiverAddress, ethers.parseEther('100'))
    const messageReceiverImpersonator = await ethers.getSigner(messageReceiverAddress)

    const TestMessageProcessorFactory = await ethers.getContractFactory('TestMessageProcessor')
    const testMessageProcessor = await TestMessageProcessorFactory.deploy(messageSender)
    const settlementChannel = {
      messageReceiver: await messageReceiver.getAddress(),
      settlementContract: await testMessageProcessor.getAddress()
    }
    const settlementChannelHash = ethers.keccak256(
      ethers.AbiCoder.defaultAbiCoder().encode(
        ['address', 'address'],
        [settlementChannel.messageReceiver, settlementChannel.settlementContract]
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
      newMessageSender,
      messageReceiver,
      newMessageReceiver,
      messageReceiverImpersonator,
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

    it('Should not be possible to schedule an update to protocol guarantee without manager', async function () {
      const { other, attestationHandler, newProtocolGuarantees } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleUserGuaranteesHandlerUpdate & updateUserGuaranteesHandler', function () {
    it('Should initiate updating a user guarantees handler', async function () {
      const { manager, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)

      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)

      expect(await attestationHandler.changeUserGuaranteesHandler(newUserGuaranteesHandler)).to.equal(
        nextBlockTimestampWithDelay
      )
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

    it('Should not be possible to schedule an update a user guarantees handler without manager', async function () {
      const { other, attestationHandler, newUserGuaranteesHandler } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleEntryPointUpdate & updateEntryPoint', function () {
    it('Should initiate updating a entry point', async function () {
      const { chainId, manager, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      expect(await attestationHandler.changeEntryPoints(chainId, entryPoint)).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)

      expect(await attestationHandler.changeEntryPoints(chainId, entryPoint)).to.equal(nextBlockTimestampWithDelay)
    })

    it('Should emit event after initiatition of updating a entry point', async function () {
      const { chainId, manager, attestationHandler, delay, entryPoint } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint))
        .to.emit(attestationHandler, 'EntryPointUpdateScheduled')
        .withArgs(chainId, entryPoint, nextBlockTimestampWithDelay)
    })

    it('Should finalize updating a entry point', async function () {
      const { chainId, manager, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      expect(await attestationHandler.entryPoints(chainId)).to.equal(ethers.ZeroAddress)

      await time.increase(delay)

      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      expect(await attestationHandler.changeEntryPoints(chainId, entryPoint)).to.equal(0n)
      expect(await attestationHandler.entryPoints(chainId)).to.equal(entryPoint)
    })

    it('Should emit event after finalizing updating a entry point', async function () {
      const { chainId, manager, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)

      await expect(attestationHandler.updateEntryPoint(chainId, entryPoint))
        .to.emit(attestationHandler, 'EntryPointUpdated')
        .withArgs(chainId, entryPoint)
    })

    it('Should not be able to call scheduling with same entry point', async function () {
      const { chainId, manager, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)

      expect(await attestationHandler.changeEntryPoints(chainId, entryPoint)).to.equal(nextBlockTimestampWithDelay)

      await expect(
        attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize updating a entry point without scheduling it', async function () {
      const { chainId, attestationHandler, entryPoint } = await loadFixture(fixture)

      await expect(attestationHandler.updateEntryPoint(chainId, entryPoint)).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize updating a entry point before timestamp', async function () {
      const { chainId, manager, attestationHandler, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      expect(await attestationHandler.entryPoints(chainId)).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.changeEntryPoints(chainId, entryPoint)).to.not.equal(0)

      await expect(attestationHandler.updateEntryPoint(chainId, entryPoint)).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a entry point as a zero address', async function () {
      const { chainId, manager, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidEntryPoint')
    })

    it('Should not be possible to schedule an update a entry point without manager', async function () {
      const { chainId, other, attestationHandler, entryPoint } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleEntryPointUpdate(chainId, entryPoint))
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
          [settlementChannel.messageReceiver, settlementChannel.settlementContract],
          nextBlockTimestampWithDelay
        )
    })

    it('Should finalize trusting a settlement channel', async function () {
      const { chainId, manager, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)

      await time.increase(delay)

      await attestationHandler.addSettlementChannel(chainId, settlementChannel)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(0n)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(
        settlementChannel.messageReceiver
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
        .withArgs(chainId, [settlementChannel.messageReceiver, settlementChannel.settlementContract])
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
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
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
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )

      await attestationHandler.connect(manager).scheduleAddingSettlementChannel(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.changeSettlementChannels(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )
    })

    it('Should not be possible to schedule a trust in settlement channel without manager', async function () {
      const { chainId, other, attestationHandler, settlementChannel } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleAddingSettlementChannel(chainId, settlementChannel))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleMessageSenderUpdate & updateMessageSender', function () {
    it('Should initiate updating a message sender', async function () {
      const { manager, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)
      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)

      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.changeMessageSender()).messageSender).to.equal(newMessageSender)
    })

    it('Should be possible to initiate updating a message sender one after the other, overwriting the previous one', async function () {
      const { manager, attestationHandler, delay, newMessageSender, other } = await loadFixture(fixture)
      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(0n)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(other)

      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.changeMessageSender()).messageSender).to.equal(other)

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay)
      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)

      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.changeMessageSender()).messageSender).to.equal(newMessageSender)
    })

    it('Should emit event after initiatition of updating a message sender', async function () {
      const { manager, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender))
        .to.emit(attestationHandler, 'MessageSenderUpdateScheduled')
        .withArgs(newMessageSender, nextBlockTimestampWithDelay)
    })

    it('Should finalize updating a message sender', async function () {
      const { manager, attestationHandler, delay, messageSender, newMessageSender } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)
      expect(await attestationHandler.messageSender()).to.equal(messageSender)

      await time.increase(delay)

      await attestationHandler.updateMessageSender()
      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(0n)
      expect(await attestationHandler.messageSender()).to.equal(newMessageSender)
    })

    it('Should emit event after finalizing updating a message sender', async function () {
      const { manager, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)
      await time.increase(delay)

      await expect(attestationHandler.updateMessageSender())
        .to.emit(attestationHandler, 'MessageSenderUpdated')
        .withArgs(newMessageSender)
    })

    it('Should not be able to call scheduling with same message sender', async function () {
      const { manager, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)

      expect((await attestationHandler.changeMessageSender()).timestamp).to.equal(nextBlockTimestampWithDelay)

      await expect(
        attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize updating a message sender without scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.updateMessageSender()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize updating a message sender before timestamp', async function () {
      const { manager, attestationHandler, messageSender, newMessageSender } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleMessageSenderUpdate(newMessageSender)
      expect(await attestationHandler.messageSender()).to.equal(messageSender)
      expect((await attestationHandler.changeMessageSender()).timestamp).to.not.equal(0)

      await expect(attestationHandler.updateMessageSender()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a message sender as a zero address', async function () {
      const { manager, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(manager).scheduleMessageSenderUpdate(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidMessageSender')
    })

    it('Should not be possible to schedule an update to message sender without manager', async function () {
      const { other, attestationHandler, newMessageSender } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleMessageSenderUpdate(newMessageSender))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleMessageReceiverUpdate & updateMessageReceiver', function () {
    it('Should initiate updating a message receiver', async function () {
      const { manager, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)
      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)

      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.changeMessageReceiver()).messageReceiver).to.equal(newMessageReceiver)
    })

    it('Should be possible to initiate updating a message receiver one after the other, overwriting the previous one', async function () {
      const { manager, attestationHandler, delay, newMessageReceiver, other } = await loadFixture(fixture)
      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(0n)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(other)

      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.changeMessageReceiver()).messageReceiver).to.equal(other)

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay)
      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)

      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.changeMessageReceiver()).messageReceiver).to.equal(newMessageReceiver)
    })

    it('Should emit event after initiatition of updating a message receiver', async function () {
      const { manager, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver))
        .to.emit(attestationHandler, 'MessageReceiverUpdateScheduled')
        .withArgs(newMessageReceiver, nextBlockTimestampWithDelay)
    })

    it('Should finalize updating a message receiver', async function () {
      const { manager, attestationHandler, delay, messageReceiver, newMessageReceiver } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)
      expect(await attestationHandler.messageReceiver()).to.equal(messageReceiver)

      await time.increase(delay)

      await attestationHandler.updateMessageReceiver()
      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(0n)
      expect(await attestationHandler.messageReceiver()).to.equal(newMessageReceiver)
    })

    it('Should emit event after finalizing updating a message receiver', async function () {
      const { manager, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)
      await time.increase(delay)

      await expect(attestationHandler.updateMessageReceiver())
        .to.emit(attestationHandler, 'MessageReceiverUpdated')
        .withArgs(newMessageReceiver)
    })

    // As this is potentially called by the DAO, the only revert possibility is kept if the message receiver is a zero address
    it('Should be able to call scheduling with same message receiver without any effect', async function () {
      const { manager, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)

      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.equal(nextBlockTimestampWithDelay)

      await expect(
        attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize updating a message receiver without scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.updateMessageReceiver()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize updating a message receiver before timestamp', async function () {
      const { manager, attestationHandler, messageReceiver, newMessageReceiver } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleMessageReceiverUpdate(newMessageReceiver)
      expect(await attestationHandler.messageReceiver()).to.equal(messageReceiver)
      expect((await attestationHandler.changeMessageReceiver()).timestamp).to.not.equal(0)

      await expect(attestationHandler.updateMessageReceiver()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a message receiver as a zero address', async function () {
      const { manager, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(manager).scheduleMessageReceiverUpdate(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidMessageReceiver')
    })

    it('Should not be possible to schedule an update to message receiver without manager', async function () {
      const { other, attestationHandler, newMessageReceiver } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleMessageReceiverUpdate(newMessageReceiver))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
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
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        userGuaranteesHandler,
        userGuarantee,
        attestation,
        settlement,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      const CrossChainMessageReceiverFactory = await ethers.getContractFactory('TestMessageReceiver')
      const TestMessageProcessorFactory = await ethers.getContractFactory('TestMessageProcessor')

      const crossChainMessageReceiver1 = await CrossChainMessageReceiverFactory.deploy(messageSender)
      const testMessageProcessor1 = await TestMessageProcessorFactory.deploy(crossChainMessageReceiver1)
      const settlementChannel1 = {
        messageReceiver: await crossChainMessageReceiver1.getAddress(),
        settlementContract: await testMessageProcessor1.getAddress()
      }

      const crossChainMessageReceiver2 = await CrossChainMessageReceiverFactory.deploy(messageSender)
      const testMessageProcessor2 = await TestMessageProcessorFactory.deploy(crossChainMessageReceiver2)
      const settlementChannel2 = {
        messageReceiver: await crossChainMessageReceiver2.getAddress(),
        settlementContract: await testMessageProcessor2.getAddress()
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
      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)

      await time.increase(delay)

      await attestationHandler.addSettlementChannel(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler.addSettlementChannel(attestationV1.debits[1].chainId, settlementChannel2)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))
      await protocolGuarantees.connect(manager).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      await attestationHandler.bridgeVerificationReceipt(attestationV1)
      const indexHash1 = await testMessageProcessor1.calculateIndexHash(
        attestationV1.debits[0].chainId,
        attestationHandler,
        1
      )
      const indexHash2 = await testMessageProcessor1.calculateIndexHash(
        attestationV1.debits[1].chainId,
        attestationHandler,
        1
      )
      expect(await testMessageProcessor1.hashes(indexHash1)).to.equal(settlementHash1)
      expect(await testMessageProcessor2.hashes(indexHash2)).to.equal(settlementHash2)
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
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1))
        .to.be.revertedWithCustomError(attestationHandler, 'ProtocolGuaranteesNotProven')
        .withArgs(protocolGuarantees)
    })

    it('Should not bridge a verification receipt if user guarantee not proven', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(manager).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'UserGuaranteeNotProven'
      )
    })

    it('Should not bridge a verification receipt if enough gas for sending message not provided', async function () {
      const {
        chainId,
        manager,
        attestationHandler,
        delay,
        messageSender,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        userGuaranteesHandler,
        userGuarantee,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(manager).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))
      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))

      await messageSender.setMessageFee(1)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'InsufficientMessageFee'
      )
    })
  })

  describe('processMessageFromReceiver', function () {
    it('Should receive and record an attestation', async function () {
      const { chainId, manager, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      const attestationHash = ethers.id('attestation')
      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHash)
      expect(await attestationHandler.attestationRecorded(attestationHash)).to.be.true
    })

    it('Should emit an event', async function () {
      const { chainId, manager, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      const attestationHash = ethers.id('attestation')
      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await expect(
        attestationHandler
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(chainId, entryPoint, attestationHash)
      )
        .to.emit(attestationHandler, 'SafenetAttestationRecorded')
        .withArgs(attestationHash)
    })

    it('Should revert if called by an untrusted entry point and chain', async function () {
      const { chainId, manager, other, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await expect(
        attestationHandler
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(chainId + 1n, entryPoint, ethers.ZeroHash)
      )
        .to.be.revertedWithCustomError(attestationHandler, 'InvalidSender')
        .withArgs(entryPoint)
      await expect(
        attestationHandler
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(chainId, other, ethers.ZeroHash)
      )
        .to.be.revertedWithCustomError(attestationHandler, 'InvalidSender')
        .withArgs(other)
    })

    it('Should revert if called by an untrusted message channel', async function () {
      const { chainId, manager, other, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(manager).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.updateEntryPoint(chainId, entryPoint)
      await expect(
        attestationHandler.connect(other).processMessageFromReceiver(chainId, entryPoint, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(attestationHandler, 'UntrustedReceiver')
    })
  })
})
