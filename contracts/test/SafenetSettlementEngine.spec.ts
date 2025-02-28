import { loadFixture, time, impersonateAccount, setBalance } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import {
  TestERC20,
  TestERC20WithReturnData,
  TestERC20WithGibberishReturnData,
  TestRevertingERC20
} from '../typechain-types'
import { Settlement } from '../typechain-types/src/SafenetSettlementEngine'
import { TestSettlement } from '../typechain-types/src/test/TestSettlement'
import {
  deployLocalMessageReceiver,
  deployLocalMessageSender,
  deploySafeContracts,
  deploySettlementEngine
} from './deploy'
import { createSafe } from './utils/safe'
import {
  getSettlementEngineParamsAsStructOutput,
  getSettlementStateAsStructOutput,
  hashDebit,
  SettlementState
} from './utils/settlement'

describe('SafenetSettlementEngine', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, owner, attestationHandler, initiator, other] = await ethers.getSigners()
    const TestSettlementFactory = await ethers.getContractFactory('TestSettlement')
    const testSettlement = (await TestSettlementFactory.deploy()) as unknown as TestSettlement
    const TestERC20Factory = await ethers.getContractFactory('TestERC20')
    const testERC20 = (await TestERC20Factory.deploy()) as unknown as TestERC20
    const TestRevertingERC20Factory = await ethers.getContractFactory('TestRevertingERC20')
    const testRevertingERC20 = (await TestRevertingERC20Factory.deploy()) as unknown as TestRevertingERC20
    const TestERC20WithReturnDataFactory = await ethers.getContractFactory('TestERC20WithReturnData')
    const testERC20WithReturnData =
      (await TestERC20WithReturnDataFactory.deploy()) as unknown as TestERC20WithReturnData
    const TestERC20WithGibberishReturnDataFactory = await ethers.getContractFactory('TestERC20WithGibberishReturnData')
    const testERC20WithGibberishReturnData =
      (await TestERC20WithGibberishReturnDataFactory.deploy()) as unknown as TestERC20WithGibberishReturnData

    const { messageSender } = await deployLocalMessageSender({})
    const { messageReceiver } = await deployLocalMessageReceiver({ messageSender: await messageSender.getAddress() })

    const messageReceiverAddress = await messageReceiver.getAddress()
    await impersonateAccount(messageReceiverAddress)
    await setBalance(messageReceiverAddress, ethers.parseEther('100'))
    const messageReceiverImpersonator = await ethers.getSigner(messageReceiverAddress)

    const {
      settlementEngine,
      options: { settlementEngineParams, homeChainId }
    } = await deploySettlementEngine({
      attestationHandler: await attestationHandler.getAddress(),
      messageReceiver: messageReceiverAddress
    })

    const { safeProxyFactory, safe: safeSingleton } = await deploySafeContracts()

    const safe = await createSafe({
      owner: owner,
      safeModule: await settlementEngine.getAddress(),
      safeProxyFactory,
      singleton: safeSingleton
    })
    await testERC20.mint(safe.getAddress(), ethers.parseEther('100'))

    return {
      attestationHandler,
      chainId,
      homeChainId,
      owner,
      other,
      initiator,
      settlementEngine,
      settlementEngineParams,
      messageSender,
      messageReceiver,
      messageReceiverImpersonator,
      testSettlement,
      testERC20,
      testRevertingERC20,
      testERC20WithReturnData,
      testERC20WithGibberishReturnData,
      safe
    }
  }

  describe('constructor', function () {
    it('Should set the settlement engine params', async function () {
      const { settlementEngine, settlementEngineParams } = await loadFixture(fixture)
      expect(await settlementEngine.settlementEngineParams()).to.deep.equal(
        getSettlementEngineParamsAsStructOutput(settlementEngineParams)
      )
    })

    it('Should set the attestation handler', async function () {
      const { settlementEngine, attestationHandler } = await loadFixture(fixture)
      expect(await settlementEngine.ATTESTATION_HANDLER()).to.equal(attestationHandler)
    })

    it('Should set the home chain selector', async function () {
      const { settlementEngine, homeChainId } = await loadFixture(fixture)
      expect(await settlementEngine.HOME_CHAIN_ID()).to.equal(homeChainId)
    })
  })

  describe('proof process', function () {
    it('should prove a settlement', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        messageReceiverImpersonator,
        initiator
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.connect(initiator).init(settlement, {
        value: settlementEngineParams.collateral
      })

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await settlementEngine
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)

      expect(await settlementEngine.getSettlementState(settlementHash)).to.deep.equal(
        await getSettlementStateAsStructOutput({
          finalizedAt: BigInt(timestamp) + 2n,
          status: SettlementState.PROVEN,
          challenger: ethers.ZeroAddress,
          initiator
        })
      )
    })

    it('should not allow proving a settlement that has been finalized', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        messageReceiverImpersonator
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt)

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidProofPeriod')
    })

    it('should not allow proving a settled settlement', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        messageReceiverImpersonator,
        safe
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: ethers.hexlify(ethers.randomBytes(20)),
        amount: ethers.hexlify(ethers.randomBytes(32)),
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementStruct: Settlement.V1Struct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp,
        debitIndex: ethers.hexlify(ethers.randomBytes(8)),
        debit,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20))
      }

      const settlementHeader: Settlement.V1HeaderStruct = {
        attestationHash: settlementStruct.attestationHash,
        attestationTimestamp: settlementStruct.attestationTimestamp,
        liquidityProvider: settlementStruct.liquidityProvider,
        debitIndex: settlementStruct.debitIndex,
        debitRootHash: hashDebit(debit)
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlementHeader)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlementHeader, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await settlementEngine.execute(settlementStruct)

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForProof')
    })

    it('should not allow proving a proven settlement', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        messageReceiverImpersonator
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await settlementEngine
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)

      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForProof')
    })

    it('should not allow proving a failed settlement', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        messageReceiverImpersonator,
        homeChainId,
        testSettlement,
        attestationHandler,
        other
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      await settlementEngine.connect(other).challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt)
      await settlementEngine.finishChallenge(settlementHash)

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForProof')
    })

    it('should emit an event', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        messageReceiverImpersonator
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      )
        .to.emit(settlementEngine, 'SettlementProven')
        .withArgs(settlementHash)
    })
  })

  describe('processMessageFromReceiver', function () {
    it('should only be callable by the attestation handler', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        messageReceiverImpersonator,
        other
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine.connect(messageReceiverImpersonator).processMessageFromReceiver(homeChainId, other, dataBytes)
      )
        .to.be.revertedWithCustomError(settlementEngine, 'InvalidSender')
        .withArgs(other.address)
    })

    it('should only be callable by the receiver contract', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        other
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine.connect(other).processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'UntrustedReceiver')
    })

    it('should only be callable by the home chain', async function () {
      const {
        chainId,
        homeChainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        messageReceiverImpersonator,
        attestationHandler
      } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId + 1n, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidSourceChainIdForCrossChainMessage')
    })

    it('should fail if the data length is not 32', async function () {
      const { settlementEngine, settlementEngineParams, homeChainId, messageReceiverImpersonator, attestationHandler } =
        await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp - 1,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      let dataBytes = ethers.hexlify(ethers.randomBytes(64))
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidCrossChainMessageDataLength')

      dataBytes = '0x'
      await expect(
        settlementEngine
          .connect(messageReceiverImpersonator)
          .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidCrossChainMessageDataLength')
    })
  })
})
