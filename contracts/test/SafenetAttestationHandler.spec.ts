import { loadFixture, impersonateAccount, setBalance, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { MockContract, TestProtocolGuarantee, TestUserGuarantee } from '../typechain-types'
import {
  deployAttestationHandler,
  deployEntryPoint,
  deployLocalMessageReceiver,
  deployLocalMessageSender,
  deployUserGuaranteesHandler
} from './deploy'
import { RecordKind } from './utils/attestation'
import {
  getEntryPointsUpdateConfigStructFromContractOutput,
  getProtocolGuaranteesUpdateConfigStructFromContractOutput,
  getUserGuaranteesUpdateConfigStructFromContractOutput
} from './utils/attestationHandler'
import { getSettlementStructFromContractOutput } from './utils/settlement'

describe('SafenetAttestationHandler', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, owner, other, safe] = await ethers.getSigners()

    const TestProtocolGuarantee = await ethers.getContractFactory('TestProtocolGuarantee')
    const protocolGuarantees = (await TestProtocolGuarantee.deploy()) as unknown as TestProtocolGuarantee
    const newProtocolGuarantees = (await TestProtocolGuarantee.deploy()) as unknown as TestProtocolGuarantee

    const mockContractFactory = await ethers.getContractFactory('MockContract')
    const mockContract = (await mockContractFactory.deploy()) as unknown as MockContract

    const TestUserGuarantee = await ethers.getContractFactory('TestUserGuarantee')
    const userGuarantee = (await TestUserGuarantee.deploy()) as unknown as TestUserGuarantee

    const { userGuaranteesHandler } = await deployUserGuaranteesHandler({
      owner: owner.address
    })
    await userGuaranteesHandler.connect(owner).registerGuarantee(userGuarantee)
    await userGuaranteesHandler.connect(safe).installGuarantee(userGuarantee)

    const { userGuaranteesHandler: newUserGuaranteesHandler } = await deployUserGuaranteesHandler({
      owner: owner.address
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
      owner: owner.address,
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

    await attestationHandler.connect(owner).scheduleMessageSenderUpdate(messageSender)
    await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(messageReceiver)
    await time.increase(delay)
    await attestationHandler.finalizeMessageSenderUpdate()
    await attestationHandler.finalizeMessageReceiverUpdate()

    const messageReceiverAddress = await messageReceiver.getAddress()
    await impersonateAccount(messageReceiverAddress)
    await setBalance(messageReceiverAddress, ethers.parseEther('100'))
    const messageReceiverImpersonator = await ethers.getSigner(messageReceiverAddress)

    const TestMessageProcessorFactory = await ethers.getContractFactory('TestMessageProcessor')
    const testMessageProcessor = await TestMessageProcessorFactory.deploy(messageReceiver)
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
      owner,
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

  describe('initializer', function () {
    it('Should initialize the contract with the correct values', async function () {
      const { owner, attestationHandler, chainId, entryPoint, settlementChannel } = await loadFixture(fixture)

      expect(await attestationHandler.entryPoints(chainId)).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.settlementChannels(chainId)).to.deep.equal([
        ethers.ZeroAddress,
        ethers.ZeroAddress
      ])

      await attestationHandler.connect(owner).initializer([chainId], [entryPoint], [settlementChannel])

      expect(await attestationHandler.entryPoints(chainId)).to.equal(entryPoint)
      expect(await attestationHandler.settlementChannels(chainId)).to.deep.equal(Object.values(settlementChannel))
    })

    it('Should not be possible to initialize without owner', async function () {
      const { other, attestationHandler, chainId, entryPoint, settlementChannel } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(other).initializer([chainId], [entryPoint], [settlementChannel])
      ).to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
    })

    it('Should not be possible to initialize the contract twice', async function () {
      const { owner, attestationHandler, chainId, entryPoint, settlementChannel } = await loadFixture(fixture)

      expect(await attestationHandler.entryPoints(chainId)).to.equal(ethers.ZeroAddress)
      await attestationHandler.connect(owner).initializer([chainId], [entryPoint], [settlementChannel])
      expect(await attestationHandler.entryPoints(chainId)).to.equal(entryPoint)

      await expect(
        attestationHandler.connect(owner).initializer([chainId], [entryPoint], [settlementChannel])
      ).to.be.revertedWithCustomError(attestationHandler, 'InitializerAlreadyCalled')
    })

    it('Should not be possible to initialize with different lengths', async function () {
      const { owner, attestationHandler, chainId, entryPoint, settlementChannel } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(owner).initializer([chainId], [entryPoint], [settlementChannel, settlementChannel])
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidParameterLength')
      await expect(
        attestationHandler.connect(owner).initializer([chainId], [entryPoint, entryPoint], [settlementChannel])
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidParameterLength')
    })
  })

  describe('scheduleProtocolGuaranteesUpdate & finalizeProtocolGuaranteesUpdate', function () {
    it('Should initiate updating a protocol guarantee', async function () {
      const { owner, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      expect(
        getProtocolGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledProtocolGuaranteesUpdate()
        )
      ).to.deep.equal({
        protocolGuarantees: ethers.ZeroAddress,
        timestamp: 0n
      })

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledProtocolGuaranteesUpdate()
        )
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should emit event after initiatition of updating a protocol guarantee', async function () {
      const { owner, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees))
        .to.emit(attestationHandler, 'ProtocolGuaranteesUpdateScheduled')
        .withArgs([newProtocolGuarantees, nextBlockTimestampWithDelay])
    })

    it('Should finalize updating a protocol guarantee', async function () {
      const { owner, attestationHandler, delay, protocolGuarantees, newProtocolGuarantees } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      expect(await attestationHandler.protocolGuarantees()).to.equal(protocolGuarantees)

      await time.increase(delay)

      await attestationHandler.finalizeProtocolGuaranteesUpdate()
      expect(
        getProtocolGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledProtocolGuaranteesUpdate()
        )
      ).to.deep.equal({
        protocolGuarantees: ethers.ZeroAddress,
        timestamp: 0n
      })
      expect(await attestationHandler.protocolGuarantees()).to.equal(newProtocolGuarantees)
    })

    it('Should emit event after finalizing updating a protocol guarantee', async function () {
      const { owner, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      await time.increase(delay)

      await expect(attestationHandler.finalizeProtocolGuaranteesUpdate())
        .to.emit(attestationHandler, 'ProtocolGuaranteesUpdated')
        .withArgs(newProtocolGuarantees)
    })

    it('Should be able to overwrite initiating a new protocol guarantee', async function () {
      const { owner, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledProtocolGuaranteesUpdate()
        )
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      const TestProtocolGuarantee = await ethers.getContractFactory('TestProtocolGuarantee')
      const anotherProtocolGuarantees = await TestProtocolGuarantee.deploy()

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(anotherProtocolGuarantees)

      expect(
        getProtocolGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledProtocolGuaranteesUpdate()
        )
      ).to.deep.equal({
        protocolGuarantees: await anotherProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should not be able to call scheduling with same protocol guarantee', async function () {
      const { owner, attestationHandler, delay, newProtocolGuarantees } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)

      expect(
        getProtocolGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledProtocolGuaranteesUpdate()
        )
      ).to.deep.equal({
        protocolGuarantees: await newProtocolGuarantees.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      await expect(
        attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize trusting a settlement channel before scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.finalizeProtocolGuaranteesUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize trusting a settlement channel before timestamp', async function () {
      const { owner, attestationHandler, protocolGuarantees, newProtocolGuarantees } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees)
      expect(await attestationHandler.protocolGuarantees()).to.equal(protocolGuarantees)
      expect(await attestationHandler.scheduledProtocolGuaranteesUpdate()).to.not.equal(0)

      await expect(attestationHandler.finalizeProtocolGuaranteesUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a protocol guarantee without interface support', async function () {
      const { owner, attestationHandler, mockContract } = await loadFixture(fixture)
      await mockContract.givenAnyReturnBool(false)

      await expect(
        attestationHandler.connect(owner).scheduleProtocolGuaranteesUpdate(mockContract)
      ).to.be.revertedWithCustomError(attestationHandler, 'GuaranteeDoesNotSupportInterface')
    })

    it('Should not be possible to schedule an update to protocol guarantee without owner', async function () {
      const { other, attestationHandler, newProtocolGuarantees } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleProtocolGuaranteesUpdate(newProtocolGuarantees))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleUserGuaranteesHandlerUpdate & finalizeUserGuaranteesHandlerUpdate', function () {
    it('Should initiate updating a user guarantees handler', async function () {
      const { owner, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)

      expect(
        getUserGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledUserGuaranteesHandlerUpdate()
        )
      ).to.deep.equal({
        userGuaranteesHandler: ethers.ZeroAddress,
        timestamp: 0n
      })

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)

      expect(
        getUserGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledUserGuaranteesHandlerUpdate()
        )
      ).to.deep.equal({
        userGuaranteesHandler: await newUserGuaranteesHandler.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should emit event after initiatition of updating a user guarantees handler', async function () {
      const { owner, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler))
        .to.emit(attestationHandler, 'UserGuaranteesHandlerUpdateScheduled')
        .withArgs([newUserGuaranteesHandler, nextBlockTimestampWithDelay])
    })

    it('Should finalize updating a user guarantees handler', async function () {
      const { owner, attestationHandler, delay, userGuaranteesHandler, newUserGuaranteesHandler } =
        await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(userGuaranteesHandler)

      await time.increase(delay)

      await attestationHandler.finalizeUserGuaranteesHandlerUpdate()
      expect(
        getUserGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledUserGuaranteesHandlerUpdate()
        )
      ).to.deep.equal({
        userGuaranteesHandler: ethers.ZeroAddress,
        timestamp: 0n
      })
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(newUserGuaranteesHandler)
    })

    it('Should emit event after finalizing updating a user guarantees handler', async function () {
      const { owner, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      await time.increase(delay)

      await expect(attestationHandler.finalizeUserGuaranteesHandlerUpdate())
        .to.emit(attestationHandler, 'UserGuaranteesHandlerUpdated')
        .withArgs(newUserGuaranteesHandler)
    })

    it('Should be able to overwrite initiating a new user guarantees handler', async function () {
      const { owner, other, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)

      expect(
        getUserGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledUserGuaranteesHandlerUpdate()
        )
      ).to.deep.equal({
        userGuaranteesHandler: await newUserGuaranteesHandler.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      const { userGuaranteesHandler: anotherUserGuaranteesHandler } = await deployUserGuaranteesHandler({
        owner: other.address
      })

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(anotherUserGuaranteesHandler)

      expect(
        getUserGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledUserGuaranteesHandlerUpdate()
        )
      ).to.deep.equal({
        userGuaranteesHandler: await anotherUserGuaranteesHandler.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should not be able to call scheduling with same user guarantees handler', async function () {
      const { owner, attestationHandler, delay, newUserGuaranteesHandler } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)

      expect(
        getUserGuaranteesUpdateConfigStructFromContractOutput(
          await attestationHandler.scheduledUserGuaranteesHandlerUpdate()
        )
      ).to.deep.equal({
        userGuaranteesHandler: await newUserGuaranteesHandler.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      await expect(
        attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize trusting a settlement channel without scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.finalizeUserGuaranteesHandlerUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize trusting a settlement channel before timestamp', async function () {
      const { owner, attestationHandler, userGuaranteesHandler, newUserGuaranteesHandler } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler)
      expect(await attestationHandler.userGuaranteesHandler()).to.equal(userGuaranteesHandler)
      expect(await attestationHandler.scheduledUserGuaranteesHandlerUpdate()).to.not.equal(0)

      await expect(attestationHandler.finalizeUserGuaranteesHandlerUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a user guarantees handler as a zero address', async function () {
      const { owner, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(owner).scheduleUserGuaranteesHandlerUpdate(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidUserGuaranteesHandler')
    })

    it('Should not be possible to schedule an update a user guarantees handler without owner', async function () {
      const { other, attestationHandler, newUserGuaranteesHandler } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleUserGuaranteesHandlerUpdate(newUserGuaranteesHandler))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleEntryPointUpdate & finalizeEntryPointUpdate', function () {
    it('Should initiate updating a entrypoint', async function () {
      const { chainId, owner, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      expect(
        getEntryPointsUpdateConfigStructFromContractOutput(await attestationHandler.scheduledEntryPointsUpdate(chainId))
      ).to.deep.equal({
        entryPoint: ethers.ZeroAddress,
        timestamp: 0n
      })

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)

      expect(
        getEntryPointsUpdateConfigStructFromContractOutput(await attestationHandler.scheduledEntryPointsUpdate(chainId))
      ).to.deep.equal({
        entryPoint: await entryPoint.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })
    })

    it('Should emit event after initiatition of updating a entrypoint', async function () {
      const { chainId, owner, attestationHandler, delay, entryPoint } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint))
        .to.emit(attestationHandler, 'EntryPointUpdateScheduled')
        .withArgs(chainId, [entryPoint, nextBlockTimestampWithDelay])
    })

    it('Should finalize updating a entrypoint', async function () {
      const { chainId, owner, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      expect(await attestationHandler.entryPoints(chainId)).to.equal(ethers.ZeroAddress)

      await time.increase(delay)

      await attestationHandler.finalizeEntryPointUpdate(chainId)
      expect(
        getEntryPointsUpdateConfigStructFromContractOutput(await attestationHandler.scheduledEntryPointsUpdate(chainId))
      ).to.deep.equal({
        entryPoint: ethers.ZeroAddress,
        timestamp: 0n
      })
      expect(await attestationHandler.entryPoints(chainId)).to.equal(entryPoint)
    })

    it('Should emit event after finalizing updating a entrypoint', async function () {
      const { chainId, owner, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)

      await expect(attestationHandler.finalizeEntryPointUpdate(chainId))
        .to.emit(attestationHandler, 'EntryPointUpdated')
        .withArgs(chainId, entryPoint)
    })

    it('Should not be able to call scheduling with same entrypoint', async function () {
      const { chainId, owner, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)

      expect(
        getEntryPointsUpdateConfigStructFromContractOutput(await attestationHandler.scheduledEntryPointsUpdate(chainId))
      ).to.deep.equal({
        entryPoint: await entryPoint.getAddress(),
        timestamp: nextBlockTimestampWithDelay
      })

      await expect(
        attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize updating a entrypoint without scheduling it', async function () {
      const { chainId, attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.finalizeEntryPointUpdate(chainId)).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize updating a entrypoint before timestamp', async function () {
      const { chainId, owner, attestationHandler, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      expect(await attestationHandler.entryPoints(chainId)).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.scheduledEntryPointsUpdate(chainId)).to.not.equal(0)

      await expect(attestationHandler.finalizeEntryPointUpdate(chainId)).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a entrypoint as a zero address', async function () {
      const { chainId, owner, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidEntryPoint')
    })

    it('Should not be possible to schedule an update a entrypoint without owner', async function () {
      const { chainId, other, attestationHandler, entryPoint } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleEntryPointUpdate(chainId, entryPoint))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleAddingSettlementChannelUpdate & finalizeSettlementChannelUpdate', function () {
    it('Should schedule trusting a settlement channel', async function () {
      const { chainId, owner, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      expect(await attestationHandler.scheduledSettlementChannelsUpdate(chainId, settlementChannelHash)).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel)

      expect(await attestationHandler.scheduledSettlementChannelsUpdate(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )
    })

    it('Should emit event after initiatition of trusting a settlement channel', async function () {
      const { chainId, owner, attestationHandler, delay, settlementChannel } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel))
        .to.emit(attestationHandler, 'SettlementChannelUpdateScheduled')
        .withArgs(
          chainId,
          [settlementChannel.messageReceiver, settlementChannel.settlementContract],
          nextBlockTimestampWithDelay
        )
    })

    it('Should finalize trusting a settlement channel', async function () {
      const { chainId, owner, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)

      await time.increase(delay)

      await attestationHandler.finalizeSettlementChannelUpdate(chainId, settlementChannel)
      expect(await attestationHandler.scheduledSettlementChannelsUpdate(chainId, settlementChannelHash)).to.equal(0n)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(
        settlementChannel.messageReceiver
      )
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(
        settlementChannel.settlementContract
      )
    })

    it('Should emit event after finalizing trusting a settlement channel', async function () {
      const { chainId, owner, attestationHandler, delay, settlementChannel } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel)
      await time.increase(delay)

      await expect(attestationHandler.finalizeSettlementChannelUpdate(chainId, settlementChannel))
        .to.emit(attestationHandler, 'SettlementChannelAdded')
        .withArgs(chainId, [settlementChannel.messageReceiver, settlementChannel.settlementContract])
    })

    it('Should not finalize trusting a settlement channel before scheduling it', async function () {
      const { chainId, attestationHandler, settlementChannel } = await loadFixture(fixture)

      await expect(
        attestationHandler.finalizeSettlementChannelUpdate(chainId, settlementChannel)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateNotScheduled')
    })

    it('Should not finalize trusting a settlement channel before timestamp', async function () {
      const { chainId, owner, attestationHandler, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.scheduledSettlementChannelsUpdate(chainId, settlementChannelHash)).to.not.equal(0)

      await expect(
        attestationHandler.finalizeSettlementChannelUpdate(chainId, settlementChannel)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateNotReadyYet')
    })

    it('Should not be able to call scheduling with same chain id and settlement channel', async function () {
      const { chainId, owner, attestationHandler, delay, settlementChannel, settlementChannelHash } =
        await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel)
      expect((await attestationHandler.settlementChannels(chainId)).messageReceiver).to.equal(ethers.ZeroAddress)
      expect((await attestationHandler.settlementChannels(chainId)).settlementContract).to.equal(ethers.ZeroAddress)
      expect(await attestationHandler.scheduledSettlementChannelsUpdate(chainId, settlementChannelHash)).to.equal(
        nextBlockTimestampWithDelay
      )

      await expect(
        attestationHandler.connect(owner).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not be possible to schedule a trust in settlement channel without owner', async function () {
      const { chainId, other, attestationHandler, settlementChannel } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleAddingSettlementChannelUpdate(chainId, settlementChannel))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleMessageSenderUpdate & finalizeMessageSenderUpdate', function () {
    it('Should initiate updating a message sender', async function () {
      const { owner, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)
      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)

      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.scheduledMessageSenderUpdate()).messageSender).to.equal(newMessageSender)
    })

    it('Should be possible to initiate updating a message sender one after the other, overwriting the previous one', async function () {
      const { owner, attestationHandler, delay, newMessageSender, other } = await loadFixture(fixture)
      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(0n)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(other)

      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.scheduledMessageSenderUpdate()).messageSender).to.equal(other)

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay)
      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)

      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(nextBlockTimestampWithDelay)
      expect((await attestationHandler.scheduledMessageSenderUpdate()).messageSender).to.equal(newMessageSender)
    })

    it('Should emit event after initiatition of updating a message sender', async function () {
      const { owner, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender))
        .to.emit(attestationHandler, 'MessageSenderUpdateScheduled')
        .withArgs([newMessageSender, nextBlockTimestampWithDelay])
    })

    it('Should finalize updating a message sender', async function () {
      const { owner, attestationHandler, delay, messageSender, newMessageSender } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)
      expect(await attestationHandler.messageSender()).to.equal(messageSender)

      await time.increase(delay)

      await attestationHandler.finalizeMessageSenderUpdate()
      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(0n)
      expect(await attestationHandler.messageSender()).to.equal(newMessageSender)
    })

    it('Should emit event after finalizing updating a message sender', async function () {
      const { owner, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)
      await time.increase(delay)

      await expect(attestationHandler.finalizeMessageSenderUpdate())
        .to.emit(attestationHandler, 'MessageSenderUpdated')
        .withArgs(newMessageSender)
    })

    it('Should not be able to call scheduling with same message sender', async function () {
      const { owner, attestationHandler, delay, newMessageSender } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)

      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.equal(nextBlockTimestampWithDelay)

      await expect(
        attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize updating a message sender without scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.finalizeMessageSenderUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize updating a message sender before timestamp', async function () {
      const { owner, attestationHandler, messageSender, newMessageSender } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleMessageSenderUpdate(newMessageSender)
      expect(await attestationHandler.messageSender()).to.equal(messageSender)
      expect((await attestationHandler.scheduledMessageSenderUpdate()).timestamp).to.not.equal(0)

      await expect(attestationHandler.finalizeMessageSenderUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a message sender as a zero address', async function () {
      const { owner, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(owner).scheduleMessageSenderUpdate(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidMessageSender')
    })

    it('Should not be possible to schedule an update to message sender without owner', async function () {
      const { other, attestationHandler, newMessageSender } = await loadFixture(fixture)

      await expect(attestationHandler.connect(other).scheduleMessageSenderUpdate(newMessageSender))
        .to.be.revertedWithCustomError(attestationHandler, 'OwnableUnauthorizedAccount')
        .withArgs(other.address)
    })
  })

  describe('scheduleMessageReceiverUpdate & finalizeMessageReceiverUpdate', function () {
    it('Should initiate updating a message receiver', async function () {
      const { owner, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(0n)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)

      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(
        nextBlockTimestampWithDelay
      )
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).messageReceiver).to.equal(newMessageReceiver)
    })

    it('Should be possible to initiate updating a message receiver one after the other, overwriting the previous one', async function () {
      const { owner, attestationHandler, delay, newMessageReceiver, other } = await loadFixture(fixture)
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(0n)

      let nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(other)

      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(
        nextBlockTimestampWithDelay
      )
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).messageReceiver).to.equal(other)

      nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay)
      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)

      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(
        nextBlockTimestampWithDelay
      )
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).messageReceiver).to.equal(newMessageReceiver)
    })

    it('Should emit event after initiatition of updating a message receiver', async function () {
      const { owner, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)
      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined

      await expect(attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver))
        .to.emit(attestationHandler, 'MessageReceiverUpdateScheduled')
        .withArgs([newMessageReceiver, nextBlockTimestampWithDelay])
    })

    it('Should finalize updating a message receiver', async function () {
      const { owner, attestationHandler, delay, messageReceiver, newMessageReceiver } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)
      expect(await attestationHandler.messageReceiver()).to.equal(messageReceiver)

      await time.increase(delay)

      await attestationHandler.finalizeMessageReceiverUpdate()
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(0n)
      expect(await attestationHandler.messageReceiver()).to.equal(newMessageReceiver)
    })

    it('Should emit event after finalizing updating a message receiver', async function () {
      const { owner, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)
      await time.increase(delay)

      await expect(attestationHandler.finalizeMessageReceiverUpdate())
        .to.emit(attestationHandler, 'MessageReceiverUpdated')
        .withArgs(newMessageReceiver)
    })

    // As this is potentially called by the DAO, the only revert possibility is kept if the message receiver is a zero address
    it('Should be able to call scheduling with same message receiver without any effect', async function () {
      const { owner, attestationHandler, delay, newMessageReceiver } = await loadFixture(fixture)

      const nextBlockTimestampWithDelay = BigInt(await time.latest()) + 1n + BigInt(delay) // +1 for the next block when the transaction is mined
      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)

      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.equal(
        nextBlockTimestampWithDelay
      )

      await expect(
        attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)
      ).to.be.revertedWithCustomError(attestationHandler, 'UpdateAlreadyScheduled')
    })

    it('Should not finalize updating a message receiver without scheduling it', async function () {
      const { attestationHandler } = await loadFixture(fixture)

      await expect(attestationHandler.finalizeMessageReceiverUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotScheduled'
      )
    })

    it('Should not finalize updating a message receiver before timestamp', async function () {
      const { owner, attestationHandler, messageReceiver, newMessageReceiver } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(newMessageReceiver)
      expect(await attestationHandler.messageReceiver()).to.equal(messageReceiver)
      expect((await attestationHandler.scheduledMessageReceiverUpdate()).timestamp).to.not.equal(0)

      await expect(attestationHandler.finalizeMessageReceiverUpdate()).to.be.revertedWithCustomError(
        attestationHandler,
        'UpdateNotReadyYet'
      )
    })

    it('Should not be possible to update a message receiver as a zero address', async function () {
      const { owner, attestationHandler } = await loadFixture(fixture)

      await expect(
        attestationHandler.connect(owner).scheduleMessageReceiverUpdate(ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidMessageReceiver')
    })

    it('Should not be possible to schedule an update to message receiver without owner', async function () {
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
        owner,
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
        .connect(owner)
        .scheduleAddingSettlementChannelUpdate(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler
        .connect(owner)
        .scheduleAddingSettlementChannelUpdate(attestationV1.debits[1].chainId, settlementChannel2)
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)

      await time.increase(delay)

      await attestationHandler.finalizeSettlementChannelUpdate(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler.finalizeSettlementChannelUpdate(attestationV1.debits[1].chainId, settlementChannel2)
      await attestationHandler.finalizeEntryPointUpdate(chainId)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))
      await protocolGuarantees.connect(owner).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      const messageFee = await messageSender.getMessageFee(0, ethers.ZeroAddress, ethers.ZeroHash)

      await attestationHandler.bridgeVerificationReceipt(attestationV1, { value: messageFee })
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

    it('Should not bridge a verification receipt twice', async function () {
      const {
        chainId,
        owner,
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

      await attestationHandler
        .connect(owner)
        .scheduleAddingSettlementChannelUpdate(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler
        .connect(owner)
        .scheduleAddingSettlementChannelUpdate(attestationV1.debits[1].chainId, settlementChannel2)
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)

      await time.increase(delay)

      await attestationHandler.finalizeSettlementChannelUpdate(attestationV1.debits[0].chainId, settlementChannel1)
      await attestationHandler.finalizeSettlementChannelUpdate(attestationV1.debits[1].chainId, settlementChannel2)
      await attestationHandler.finalizeEntryPointUpdate(chainId)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))
      await protocolGuarantees.connect(owner).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      await attestationHandler.bridgeVerificationReceipt(attestationV1)

      expect(await attestationHandler.attestationBridged(attestationHandleV1.attestationHash)).to.be.true
      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'AttestationAlreadyBridged'
      )
    })

    it('Should not bridge a verification receipt if attestation from execution chain not received', async function () {
      const { attestationHandler, attestationV1 } = await loadFixture(fixture)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'AttestationNotRecorded'
      )
    })

    it('Should not bridge a verification receipt if protocol guarantee not proven', async function () {
      const {
        chainId,
        owner,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)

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
        owner,
        attestationHandler,
        delay,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(owner).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'UserGuaranteeNotProven'
      )
    })

    it('Should not bridge a verification receipt if no fee is provided for sending message', async function () {
      const {
        chainId,
        owner,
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

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(owner).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))
      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))

      const messageFee = 1n
      await messageSender.setMessageFee(messageFee)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1)).to.be.reverted
    })

    it('Should not bridge a verification receipt if enough fee for sending all messages are not provided', async function () {
      const {
        chainId,
        owner,
        attestationHandler,
        delay,
        messageSender,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        userGuaranteesHandler,
        userGuarantee,
        settlementChannel,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      for (let i = 0; i < attestationV1.debits.length; i++) {
        await attestationHandler
          .connect(owner)
          .scheduleAddingSettlementChannelUpdate(attestationV1.debits[i].chainId, settlementChannel)
      }
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      for (let i = 0; i < attestationV1.debits.length; i++) {
        await attestationHandler.finalizeSettlementChannelUpdate(attestationV1.debits[i].chainId, settlementChannel)
      }
      await attestationHandler.finalizeEntryPointUpdate(chainId)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(owner).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))
      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))

      const messageFee = 1n
      await messageSender.setMessageFee(messageFee)

      await expect(attestationHandler.bridgeVerificationReceipt(attestationV1, { value: messageFee })).to.be.reverted
    })

    it('Should not be possible to bridge a verification receipt with contract balance (from previous bridging) for sending messages', async function () {
      const {
        chainId,
        owner,
        attestationHandler,
        delay,
        messageSender,
        messageReceiverImpersonator,
        entryPoint,
        protocolGuarantees,
        userGuaranteesHandler,
        userGuarantee,
        settlementChannel,
        attestation,
        attestationV1,
        attestationHandleV1
      } = await loadFixture(fixture)

      for (let i = 0; i < attestationV1.debits.length; i++) {
        await attestationHandler
          .connect(owner)
          .scheduleAddingSettlementChannelUpdate(attestationV1.debits[i].chainId, settlementChannel)
      }
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      for (let i = 0; i < attestationV1.debits.length; i++) {
        await attestationHandler.finalizeSettlementChannelUpdate(attestationV1.debits[i].chainId, settlementChannel)
      }
      await attestationHandler.finalizeEntryPointUpdate(chainId)

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHandleV1.attestationHash)

      await protocolGuarantees.connect(owner).prove(attestationHandleV1, ethers.toUtf8Bytes('PROOF'))
      await userGuaranteesHandler.proveGuarantee(attestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))

      const messageFee = 1n
      await messageSender.setMessageFee(messageFee)

      await attestationHandler.bridgeVerificationReceipt(attestationV1, { value: messageFee * 3n }) // Sending extra fee

      const newAttestationV1 = { ...attestationV1, debits: [attestationV1.debits[0]] }
      const newAttestationHash = await attestation.getAttestationHash(chainId, attestationHandler, newAttestationV1)
      const newAttestationHandleV1 = { ...attestationHandleV1, attestationHash: newAttestationHash }

      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, newAttestationHandleV1.attestationHash)

      await protocolGuarantees.connect(owner).prove(newAttestationHandleV1, ethers.toUtf8Bytes('PROOF'))
      await userGuaranteesHandler.proveGuarantee(newAttestationHandleV1, userGuarantee, ethers.toUtf8Bytes('PROOF'))

      await expect(attestationHandler.bridgeVerificationReceipt(newAttestationV1)).to.be.revertedWithCustomError(
        attestationHandler,
        'InsufficientMessageFee'
      )
    })
  })

  describe('processMessageFromReceiver', function () {
    it('Should receive and record an attestation', async function () {
      const { chainId, owner, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      const attestationHash = ethers.id('attestation')
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)
      await attestationHandler
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(chainId, entryPoint, attestationHash)
      expect(await attestationHandler.attestationRecorded(attestationHash)).to.be.true
    })

    it('Should emit an event', async function () {
      const { chainId, owner, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      const attestationHash = ethers.id('attestation')
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)
      await expect(
        attestationHandler
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(chainId, entryPoint, attestationHash)
      )
        .to.emit(attestationHandler, 'SafenetAttestationRecorded')
        .withArgs(attestationHash)
    })

    it('Should revert if the data size is incorrect', async function () {
      const { chainId, owner, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      const wrongData = ethers.AbiCoder.defaultAbiCoder().encode(
        ['bytes32', 'bytes32'],
        [ethers.id('attestation'), ethers.id('hash')]
      )
      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)
      await expect(
        attestationHandler
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(chainId, entryPoint, wrongData)
      ).to.be.revertedWithCustomError(attestationHandler, 'InvalidCrossChainMessageDataLength')
    })

    it('Should revert if called by an untrusted entrypoint and chain', async function () {
      const { chainId, owner, other, attestationHandler, delay, messageReceiverImpersonator, entryPoint } =
        await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)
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
      const { chainId, owner, other, attestationHandler, delay, entryPoint } = await loadFixture(fixture)

      await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
      await time.increase(delay)
      await attestationHandler.finalizeEntryPointUpdate(chainId)
      await expect(
        attestationHandler.connect(other).processMessageFromReceiver(chainId, entryPoint, ethers.ZeroHash)
      ).to.be.revertedWithCustomError(attestationHandler, 'UntrustedReceiver')
    })
  })
})
