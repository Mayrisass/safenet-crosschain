import { loadFixture, time, impersonateAccount, setBalance } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import {
  TestERC20,
  TestERC20WithReturnData,
  TestERC20WithGibberishReturnData,
  TestRevertingERC20,
  TestNativeTokenReceiverReverter
} from '../typechain-types'
import { Settlement } from '../typechain-types/src/SafenetSettlementEngine'
import { TestSettlement } from '../typechain-types/src/test/TestSettlement'
import {
  deployLocalMessageReceiver,
  deployLocalMessageSender,
  deploySettlementEngine,
  deploySafeContracts
} from './deploy'
import { getBlockTimestamp } from './utils/ethereum'
import { createSafe } from './utils/safe'
import { getSettlementStateAsStructOutput, hashDebit, SettlementState } from './utils/settlement'

describe('SafenetSettlementEngine - Challenge Settlement', function () {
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

  describe('challenge', function () {
    it('should challenge the settlement, correctly update the settlement status and store the challenger address', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, other, initiator } =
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

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlement)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.connect(initiator).init(settlement, {
        value: settlementEngineParams.collateral
      })

      await settlementEngine.connect(other).challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })

      expect(await settlementEngine.getSettlementState(settlementHash)).to.deep.equal(
        await getSettlementStateAsStructOutput({
          finalizedAt: BigInt(timestamp) + 2n + BigInt(settlementEngineParams.challengePeriod),
          status: SettlementState.CHALLENGED,
          challenger: other.address,
          initiator
        })
      )
    })

    it('should not allow a settled settlement to be challenged', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, safe } = await loadFixture(fixture)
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
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: ethers.hexlify(ethers.randomBytes(8)),
        debit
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

      await expect(
        settlementEngine.challenge(settlementHash, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForChallenge')
    })

    it('should not allow a failed settlement to be challenged', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, other } = await loadFixture(fixture)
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

      await expect(
        settlementEngine.connect(other).challenge(settlementHash, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForChallenge')
    })

    it('should not allow a proven settlement to be challenged', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainId,
        attestationHandler,
        other,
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
        settlementEngine.connect(other).challenge(settlementHash, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForChallenge')
    })

    it('should not allow a challenge if the settlement is finalized', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, other } = await loadFixture(fixture)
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

      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(
        settlementEngine.connect(other).challenge(settlementHash, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'SettlementAlreadyFinalized')
    })

    it('should not allow a challenge if the settlement has been finalized after a challenge', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, other } = await loadFixture(fixture)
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

      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(
        settlementEngine.connect(other).challenge(settlementHash, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidStateForChallenge')
    })

    it('should require collateral', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, other } = await loadFixture(fixture)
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

      await time.setNextBlockTimestamp(timestamp + 2)
      await expect(settlementEngine.connect(other).challenge(settlementHash)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidCollateral'
      )
    })

    it('should emit the SettlementChallenged event', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, other } = await loadFixture(fixture)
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

      await expect(
        settlementEngine.connect(other).challenge(settlementHash, {
          value: settlementEngineParams.collateral
        })
      )
        .to.emit(settlementEngine, 'SettlementChallenged')
        .withArgs(settlementHash, other)
    })

    it('should fail if the collateral return fails', async function () {
      const {
        chainId,
        settlementEngineParams,
        attestationHandler,
        homeChainId,
        safe,
        messageReceiver,
        testSettlement
      } = await loadFixture(fixture)
      const TestNativeTokenReverter = await ethers.getContractFactory('TestNativeTokenReceiverReverter')
      const testNativeTokenReverter =
        (await TestNativeTokenReverter.deploy()) as unknown as TestNativeTokenReceiverReverter
      const testNativeTokenReverterAddress = await testNativeTokenReverter.getAddress()
      await impersonateAccount(testNativeTokenReverterAddress)
      await setBalance(testNativeTokenReverterAddress, ethers.parseEther('100'))
      const testNativeTokenReverterImpersonator = await ethers.getSigner(testNativeTokenReverterAddress)

      const { settlementEngine } = await deploySettlementEngine({
        settlementEngineParams,
        attestationHandler: attestationHandler.address,
        homeChainId,
        messageReceiver: await messageReceiver.getAddress()
      })

      const timestamp = await getBlockTimestamp(ethers.provider)
      if (!timestamp) {
        throw new Error('Failed to get block timestamp')
      }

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
        debitIndex: settlementStruct.debitIndex,
        debitRootHash: hashDebit(debit),
        liquidityProvider: settlementStruct.liquidityProvider
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlementHeader)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlementHeader, {
        value: settlementEngineParams.collateral
      })

      await settlementEngine.connect(testNativeTokenReverterImpersonator).challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.finishChallenge(settlementHash)).to.be.revertedWithCustomError(
        settlementEngine,
        'CollateralReturnFailed'
      )
    })
  })
})
