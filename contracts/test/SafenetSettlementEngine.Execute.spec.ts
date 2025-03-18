import { loadFixture, time, impersonateAccount, setBalance } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import {
  TestERC20,
  TestERC20WithReturnData,
  TestNativeTokenReceiverReverter,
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
import { getSettlementStateAsStructOutput, hashDebit, SettlementState } from './utils/settlement'

describe('SafenetSettlementEngine - Execute Settlement', function () {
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

  describe('execute', function () {
    it('should execute a settlement', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, safe, initiator } =
        await loadFixture(fixture)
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
      await settlementEngine.connect(initiator).init(settlementHeader, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await settlementEngine.execute(settlementStruct)

      expect(await settlementEngine.getSettlementState(settlementHash)).to.be.deep.equal(
        await getSettlementStateAsStructOutput({
          status: SettlementState.EXECUTED,
          finalizedAt,
          challenger: ethers.ZeroAddress,
          initiator
        })
      )
    })

    it('should return the collateral to the settlement initiator', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, safe, initiator } =
        await loadFixture(fixture)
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
      await settlementEngine.connect(initiator).init(settlementHeader, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)

      const balanceBefore = await ethers.provider.getBalance(initiator)
      const transactionReceipt = await settlementEngine.execute(settlementStruct).then((tx) => tx.wait())
      if (!transactionReceipt) {
        throw new Error('Failed to get transaction receipt')
      }

      const balanceAfter = await ethers.provider.getBalance(initiator)
      expect(balanceAfter).to.be.equal(balanceBefore + BigInt(settlementEngineParams.collateral))
    })

    it('should transfer double the collateral to the settlement initiator if the settlement was challenged and then proven', async function () {
      const {
        chainId,
        owner,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        safe,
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
      await settlementEngine.connect(initiator).init(settlementHeader, {
        value: settlementEngineParams.collateral
      })
      await settlementEngine.challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })
      const dataBytes = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [settlementHash])
      await settlementEngine
        .connect(messageReceiverImpersonator)
        .processMessageFromReceiver(homeChainId, attestationHandler, dataBytes)

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)

      const initiatorBalanceBefore = await ethers.provider.getBalance(initiator)
      const ownerBalanceBefore = await ethers.provider.getBalance(owner)
      const transactionReceipt = await settlementEngine.execute(settlementStruct).then((tx) => tx.wait())
      if (!transactionReceipt) {
        throw new Error('Failed to get transaction receipt')
      }

      const initiatorBalanceAfter = await ethers.provider.getBalance(initiator)
      const ownerBalanceAfter = await ethers.provider.getBalance(owner)
      expect(initiatorBalanceAfter).to.be.equal(initiatorBalanceBefore + BigInt(settlementEngineParams.collateral))
      expect(ownerBalanceAfter).to.be.equal(ownerBalanceBefore + BigInt(settlementEngineParams.collateral))
    })

    it('should not fail if the collateral return fails to not cause DoS', async function () {
      const {
        chainId,
        owner,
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
        messageReceiver: await messageReceiver.getAddress(),
        feeBeneficiary: await owner.getAddress()
      })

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
        debitIndex: settlementStruct.debitIndex,
        debitRootHash: hashDebit(debit),
        liquidityProvider: settlementStruct.liquidityProvider
      }

      const settlementHash = await testSettlement.getSettlementHeaderHash(chainId, settlementEngine, settlementHeader)

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.connect(testNativeTokenReverterImpersonator).init(settlementHeader, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.not.be.reverted
    })

    it('should transfer the settlement amount to the liquidity provider (token)', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, testERC20, safe } =
        await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: await testERC20.getAddress(),
        amount: ethers.parseEther('1'),
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: 0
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

      const balanceBefore = await testERC20.balanceOf(settlementStruct.liquidityProvider)
      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await settlementEngine.execute(settlementStruct)

      const balanceAfter = await testERC20.balanceOf(settlementStruct.liquidityProvider)
      expect(balanceAfter).to.be.equal(balanceBefore + debit.amount)
    })

    it('should transfer the settlement amount to the liquidity provider (native)', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, safe } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: ethers.ZeroAddress,
        amount: ethers.parseEther('1'),
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: 0
      }

      await setBalance(await safe.getAddress(), debit.amount)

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

      const balanceBefore = await ethers.provider.getBalance(settlementStruct.liquidityProvider)
      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await settlementEngine.execute(settlementStruct)

      const balanceAfter = await ethers.provider.getBalance(settlementStruct.liquidityProvider)
      expect(balanceAfter).to.be.equal(balanceBefore + debit.amount)
    })

    it('should fail if the settlement is not finalized', async function () {
      const { chainId, settlementEngine, settlementEngineParams, safe } = await loadFixture(fixture)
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
        debitIndex: settlementStruct.debitIndex,
        debitRootHash: hashDebit(debit),
        liquidityProvider: settlementStruct.liquidityProvider
      }

      await time.setNextBlockTimestamp(timestamp + 1)
      await settlementEngine.init(settlementHeader, {
        value: settlementEngineParams.collateral
      })

      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidExecutionPeriod'
      )
    })

    it('should fail if the settlement has already been executed', async function () {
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)

      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await settlementEngine.execute(settlementStruct)

      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidStateForExecution'
      )
    })

    it('should fail if the settlement was challenged', async function () {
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

      await settlementEngine.challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })

      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidStateForExecution'
      )
    })

    it('should fail if the settlement was challenged and finalized', async function () {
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

      await settlementEngine.challenge(settlementHash, {
        value: settlementEngineParams.collateral
      })

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)

      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidStateForExecution'
      )
    })

    it('should fail if the execution period has passed', async function () {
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)

      await time.setNextBlockTimestamp(finalizedAt + BigInt(settlementEngineParams.executionPeriod) + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidExecutionPeriod'
      )
    })

    it('should transfer the fee to the fee beneficiary', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, testERC20, safe } =
        await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: await testERC20.getAddress(),
        amount: 0,
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: ethers.parseEther('1')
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

      const balanceBefore = await testERC20.balanceOf(debit.feeBeneficiary)
      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await settlementEngine.execute(settlementStruct)

      const balanceAfter = await testERC20.balanceOf(debit.feeBeneficiary)
      expect(balanceAfter).to.be.equal(balanceBefore + debit.feeAmount)
    })

    it('should fail if the transfer of the settlement amount fails - revert', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, testRevertingERC20, safe } =
        await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: await testRevertingERC20.getAddress(),
        amount: 0,
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: ethers.parseEther('1')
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'SettlementAmountTransferFailed'
      )
    })

    it('should fail if the transfer of the settlement amount fails - return false', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, testERC20WithReturnData, safe } =
        await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: await testERC20WithReturnData.getAddress(),
        amount: 0,
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: ethers.parseEther('1')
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'SettlementAmountTransferFailed'
      )
    })

    it('should fail if the transfer of the settlement amount fails - gibberish return data', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        testERC20WithGibberishReturnData,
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
        token: await testERC20WithGibberishReturnData.getAddress(),
        amount: 0,
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: ethers.parseEther('1')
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'SettlementAmountTransferFailed'
      )
    })

    it('should fail if the transfer of the fee fails - revert', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, testERC20, safe } =
        await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp
      const safeTokenBalance = await testERC20.balanceOf(await safe.getAddress())

      // We set the amount to the safe token balance to ensure that the fee transfer will fail
      const debit = {
        chainId,
        safe: await safe.getAddress(),
        token: await testERC20.getAddress(),
        amount: safeTokenBalance,
        feeBeneficiary: ethers.hexlify(ethers.randomBytes(20)),
        feeAmount: ethers.parseEther('1')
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'FeeCollectionFailed'
      )
    })

    it('should emit an event', async function () {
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

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)

      await time.setNextBlockTimestamp(finalizedAt + 1n)
      await expect(settlementEngine.execute(settlementStruct))
        .to.emit(settlementEngine, 'SettlementExecuted')
        .withArgs(settlementHash)
    })
  })
})
