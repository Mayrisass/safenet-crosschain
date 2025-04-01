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
  deploySettlementEngine,
  deploySafeContracts
} from './deploy'
import { createSafe } from './utils/safe'
import { getSettlementStateAsStructOutput, SettlementState } from './utils/settlement'

describe('SafenetSettlementEngine - Finish Challenge', function () {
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
      messageReceiver: messageReceiverAddress,
      feeBeneficiary: await owner.getAddress()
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

  describe('finishChallenge', function () {
    it('should finish the challenge', async function () {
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt)
      await settlementEngine.finishChallenge(settlementHash)
      expect(await settlementEngine.getSettlementState(settlementHash)).to.deep.equal(
        await getSettlementStateAsStructOutput({
          // timestamp + init (1) + challenge (1) + challenge period
          finalizedAt: BigInt(timestamp) + 2n + BigInt(settlementEngineParams.challengePeriod),
          status: SettlementState.INVALID,
          challenger: other,
          initiator
        })
      )
    })

    it('should return both collaterals to the challenger', async function () {
      const { chainId, owner, settlementEngine, settlementEngineParams, testSettlement, other } =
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
      await settlementEngine.init(settlement, {
        value: settlementEngineParams.collateral
      })

      await settlementEngine.connect(other).challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt)
      const otherBalanceBefore = await ethers.provider.getBalance(other.address)
      const ownerBalanceBefore = await ethers.provider.getBalance(owner)
      await settlementEngine.finishChallenge(settlementHash)
      const otherBalanceAfter = await ethers.provider.getBalance(other.address)
      const ownerBalanceAfter = await ethers.provider.getBalance(owner)
      expect(otherBalanceAfter).to.equal(otherBalanceBefore + BigInt(settlementEngineParams.collateral))
      expect(ownerBalanceAfter).to.equal(ownerBalanceBefore + BigInt(settlementEngineParams.collateral))
    })

    it('should only allow finishing a challenged settlement', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement } = await loadFixture(fixture)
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

      await expect(settlementEngine.finishChallenge(settlementHash)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidStateForChallengeFinish'
      )
    })

    it('should only allow finishing finalized challenge', async function () {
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

      await expect(settlementEngine.finishChallenge(settlementHash)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidExecutionPeriod'
      )
    })

    it('should emit an event', async function () {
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
      await expect(settlementEngine.finishChallenge(settlementHash))
        .to.emit(settlementEngine, 'SettlementInvalidated')
        .withArgs(settlementHash)
    })
  })
})
