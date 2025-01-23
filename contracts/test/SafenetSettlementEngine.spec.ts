import { loadFixture, time, impersonateAccount, setBalance } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deploySettlementEngine } from '../deploy'
import {
  TestERC20,
  TestERC20WithReturnData,
  TestNativeTokenReceiverReverter,
  TestERC20WithGibberishReturnData,
  TestRevertingERC20
} from '../typechain-types'
import { Client, SafenetSettlementEngine, Settlement } from '../typechain-types/src/SafenetSettlementEngine'
import { TestSettlement } from '../typechain-types/src/test/TestSettlement'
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
    const [_deployer, manager, ccipRouter, attestationHandler, initiator, other] = await ethers.getSigners()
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
    const homeChainSelector = 73

    const settlementEngineParams: SafenetSettlementEngine.SettlementEngineParamsStruct = {
      proofPeriod: 100,
      initPeriod: 100,
      challengePeriod: 100,
      executionPeriod: 100,
      collateral: ethers.parseEther('0.1')
    }

    const { settlementEngine } = await deploySettlementEngine({
      settlementEngineParams,
      ccipRouter,
      attestationHandler,
      homeChainSelector
    })

    const safe = await createSafe({ owner: manager, safeModule: await settlementEngine.getAddress() })
    await testERC20.mint(safe.getAddress(), ethers.parseEther('100'))

    return {
      attestationHandler,
      ccipRouter,
      chainId,
      homeChainSelector,
      manager,
      other,
      initiator,
      settlementEngine,
      settlementEngineParams,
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

    it('Should set the ccip router', async function () {
      const { settlementEngine, ccipRouter } = await loadFixture(fixture)
      expect(await settlementEngine.getRouter()).to.equal(ccipRouter)
    })

    it('Should set the home chain selector', async function () {
      const { settlementEngine, homeChainSelector } = await loadFixture(fixture)
      expect(await settlementEngine.HOME_CHAIN_SELECTOR()).to.equal(homeChainSelector)
    })
  })

  describe('init', function () {
    it('Should initialize the settlement', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, initiator } =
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

      expect(await settlementEngine.getSettlementState(settlementHash)).to.deep.equal(
        await getSettlementStateAsStructOutput({
          finalizedAt: BigInt(timestamp) + 1n + BigInt(settlementEngineParams.challengePeriod),
          status: 0,
          initiator,
          challenger: ethers.ZeroAddress
        })
      )
    })

    it('should not initialize the settlement if the settlement is already initialized', async function () {
      const { settlementEngine, settlementEngineParams } = await loadFixture(fixture)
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

      await expect(
        settlementEngine.init(settlement, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'SettlementAlreadyInitialized')
    })

    it('should not initialize the settlement if the attestation is in the future', async function () {
      const { settlementEngine, settlementEngineParams } = await loadFixture(fixture)
      const block = await ethers.provider.getBlock('latest')
      if (!block) {
        throw new Error('Failed to get block timestamp')
      }
      const timestamp = block.timestamp

      const settlement: Settlement.V1HeaderStruct = {
        attestationHash: ethers.hexlify(ethers.randomBytes(32)),
        attestationTimestamp: timestamp + 2,
        liquidityProvider: ethers.hexlify(ethers.randomBytes(20)),
        debitIndex: 0,
        debitRootHash: ethers.hexlify(ethers.randomBytes(32))
      }

      await time.setNextBlockTimestamp(timestamp + 1)
      await expect(
        settlementEngine.init(settlement, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidAttestationTimestamp')
    })

    it('should not initialize the settlement if the init period has passed', async function () {
      const { settlementEngine, settlementEngineParams } = await loadFixture(fixture)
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
      await time.setNextBlockTimestamp(BigInt(timestamp) + BigInt(settlementEngineParams.initPeriod) + 1n)

      await expect(
        settlementEngine.init(settlement, {
          value: settlementEngineParams.collateral
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidAttestationTimestamp')
    })

    it('should require collateral', async function () {
      const { settlementEngine } = await loadFixture(fixture)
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

      await expect(
        settlementEngine.init(settlement, {
          value: 0
        })
      ).to.be.revertedWithCustomError(settlementEngine, 'InvalidCollateral')
    })

    it('should emit the SettlementInitiated event', async function () {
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
      await expect(
        settlementEngine.init(settlement, {
          value: settlementEngineParams.collateral
        })
      )
        .to.emit(settlementEngine, 'SettlementInitiated')
        .withArgs(settlementHash)
    })
  })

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
          status: 1,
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
        homeChainSelector,
        attestationHandler,
        other,
        ccipRouter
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

      const ccipMessage: Client.Any2EVMMessageStruct = {
        messageId: ethers.hexlify(ethers.randomBytes(32)),
        sourceChainSelector: homeChainSelector,
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
        data: settlementHash,
        destTokenAmounts: []
      }

      await settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)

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
        .withArgs(settlementHash)
    })
  })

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
          status: 2,
          challenger: other,
          initiator
        })
      )
    })

    it('should return both collaterals to the challenger', async function () {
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
      const balanceBefore = await ethers.provider.getBalance(other.address)
      await settlementEngine.finishChallenge(settlementHash)
      const balanceAfter = await ethers.provider.getBalance(other.address)
      expect(balanceAfter).to.equal(balanceBefore + BigInt(settlementEngineParams.collateral) * 2n)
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

  describe('proof process', function () {
    describe('proveHomeChainSettlement', function () {
      it('should prove a home chain settlement', async function () {
        const { chainId, settlementEngine, settlementEngineParams, testSettlement, attestationHandler, initiator } =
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

        await settlementEngine.connect(attestationHandler).proveHomeChainSettlement(settlementHash)

        expect(await settlementEngine.getSettlementState(settlementHash)).to.deep.equal(
          await getSettlementStateAsStructOutput({
            finalizedAt: BigInt(timestamp) + 2n,
            status: SettlementState.PROVEN,
            challenger: ethers.ZeroAddress,
            initiator
          })
        )
      })

      it('should emit an event', async function () {
        const { chainId, settlementEngine, settlementEngineParams, testSettlement, attestationHandler } =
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

        await expect(settlementEngine.connect(attestationHandler).proveHomeChainSettlement(settlementHash))
          .to.emit(settlementEngine, 'SettlementProven')
          .withArgs(settlementHash)
      })

      it('should not allow proving a settlement that has been finalized', async function () {
        const { chainId, settlementEngine, settlementEngineParams, testSettlement, other, attestationHandler } =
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

        await expect(
          settlementEngine.connect(attestationHandler).proveHomeChainSettlement(settlementHash)
        ).to.be.revertedWithCustomError(settlementEngine, 'InvalidProofPeriod')
      })

      it('should only be callable by the attestation handler', async function () {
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

        await expect(settlementEngine.proveHomeChainSettlement(settlementHash)).to.be.revertedWithCustomError(
          settlementEngine,
          'InvalidSender'
        )
      })
    })

    describe('proveSettlement through CCIP', function () {
      it('should prove a settlement', async function () {
        const {
          chainId,
          settlementEngine,
          settlementEngineParams,
          testSettlement,
          homeChainSelector,
          attestationHandler,
          ccipRouter,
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

        const ccipMessage: Client.Any2EVMMessageStruct = {
          messageId: ethers.hexlify(ethers.randomBytes(32)),
          sourceChainSelector: homeChainSelector,
          sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
          data: settlementHash,
          destTokenAmounts: []
        }

        await settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)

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
          homeChainSelector,
          attestationHandler,
          ccipRouter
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

        const ccipMessage: Client.Any2EVMMessageStruct = {
          messageId: ethers.hexlify(ethers.randomBytes(32)),
          sourceChainSelector: homeChainSelector,
          sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
          data: settlementHash,
          destTokenAmounts: []
        }

        await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
          settlementEngine,
          'InvalidProofPeriod'
        )
      })

      it('should not allow proving a settled settlement', async function () {
        const {
          chainId,
          settlementEngine,
          settlementEngineParams,
          testSettlement,
          homeChainSelector,
          attestationHandler,
          ccipRouter,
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

        const ccipMessage: Client.Any2EVMMessageStruct = {
          messageId: ethers.hexlify(ethers.randomBytes(32)),
          sourceChainSelector: homeChainSelector,
          sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
          data: settlementHash,
          destTokenAmounts: []
        }

        await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
          settlementEngine,
          'InvalidStateForProof'
        )
      })

      it('should not allow proving a proven settlement', async function () {
        it('should prove a settlement', async function () {
          const {
            chainId,
            settlementEngine,
            settlementEngineParams,
            testSettlement,
            homeChainSelector,
            attestationHandler,
            ccipRouter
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

          const ccipMessage: Client.Any2EVMMessageStruct = {
            messageId: ethers.hexlify(ethers.randomBytes(32)),
            sourceChainSelector: homeChainSelector,
            sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
            data: settlementHash,
            destTokenAmounts: []
          }

          await settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)

          await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
            settlementEngine,
            'InvalidStateForProof'
          )
        })
      })

      it('should not allow proving a failed settlement', async function () {
        const {
          chainId,
          settlementEngine,
          settlementEngineParams,
          ccipRouter,
          homeChainSelector,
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

        const ccipMessage: Client.Any2EVMMessageStruct = {
          messageId: ethers.hexlify(ethers.randomBytes(32)),
          sourceChainSelector: homeChainSelector,
          sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
          data: settlementHash,
          destTokenAmounts: []
        }

        await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
          settlementEngine,
          'InvalidStateForProof'
        )
      })

      it('should emit an event', async function () {
        const {
          chainId,
          settlementEngine,
          settlementEngineParams,
          testSettlement,
          homeChainSelector,
          attestationHandler,
          ccipRouter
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

        const ccipMessage: Client.Any2EVMMessageStruct = {
          messageId: ethers.hexlify(ethers.randomBytes(32)),
          sourceChainSelector: homeChainSelector,
          sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
          data: settlementHash,
          destTokenAmounts: []
        }

        await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage))
          .to.emit(settlementEngine, 'SettlementProven')
          .withArgs(settlementHash)
      })
    })
  })

  describe('ccipReceive', function () {
    it('should only be callable by the attestation handler', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, homeChainSelector, ccipRouter } =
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

      const ccipMessage: Client.Any2EVMMessageStruct = {
        messageId: ethers.hexlify(ethers.randomBytes(32)),
        sourceChainSelector: homeChainSelector,
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [ethers.hexlify(ethers.randomBytes(20))]),
        data: settlementHash,
        destTokenAmounts: []
      }

      await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidSender'
      )
    })

    it('should only be callable by the router contract', async function () {
      const {
        chainId,
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        homeChainSelector,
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

      const ccipMessage: Client.Any2EVMMessageStruct = {
        messageId: ethers.hexlify(ethers.randomBytes(32)),
        sourceChainSelector: homeChainSelector,
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
        data: settlementHash,
        destTokenAmounts: []
      }

      await expect(settlementEngine.connect(other).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidRouter'
      )
    })

    it('should only be callable by the home chain', async function () {
      const { chainId, settlementEngine, settlementEngineParams, testSettlement, ccipRouter } =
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

      const ccipMessage: Client.Any2EVMMessageStruct = {
        messageId: ethers.hexlify(ethers.randomBytes(32)),
        sourceChainSelector: ethers.hexlify(ethers.randomBytes(8)),
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [ethers.hexlify(ethers.randomBytes(20))]),
        data: settlementHash,
        destTokenAmounts: []
      }

      await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidSourceChainSelectorForCrossChainMessage'
      )
    })

    it('should fail if the data length is not 32', async function () {
      const { settlementEngine, settlementEngineParams, homeChainSelector, ccipRouter, attestationHandler } =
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

      const ccipMessage: Client.Any2EVMMessageStruct = {
        messageId: ethers.hexlify(ethers.randomBytes(32)),
        sourceChainSelector: homeChainSelector,
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [await attestationHandler.getAddress()]),
        data: ethers.hexlify(ethers.randomBytes(64)),
        destTokenAmounts: []
      }

      await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidCrossChainMessageDataLength'
      )

      ccipMessage.data = '0x'
      await expect(settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)).to.be.revertedWithCustomError(
        settlementEngine,
        'InvalidCrossChainMessageDataLength'
      )
    })
  })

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
        settlementEngine,
        settlementEngineParams,
        testSettlement,
        safe,
        homeChainSelector,
        attestationHandler,
        ccipRouter,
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
      const ccipMessage: Client.Any2EVMMessageStruct = {
        messageId: ethers.hexlify(ethers.randomBytes(32)),
        sourceChainSelector: homeChainSelector,
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [attestationHandler.address]),
        data: settlementHash,
        destTokenAmounts: []
      }
      await settlementEngine.connect(ccipRouter).ccipReceive(ccipMessage)

      const [finalizedAt] = await settlementEngine.getSettlementState(settlementHash)
      await time.setNextBlockTimestamp(finalizedAt + 1n)

      const balanceBefore = await ethers.provider.getBalance(initiator)
      const transactionReceipt = await settlementEngine.execute(settlementStruct).then((tx) => tx.wait())
      if (!transactionReceipt) {
        throw new Error('Failed to get transaction receipt')
      }

      const balanceAfter = await ethers.provider.getBalance(initiator)
      expect(balanceAfter).to.be.equal(balanceBefore + BigInt(settlementEngineParams.collateral) * 2n)
    })

    it('should fail if the collateral return fails', async function () {
      const {
        chainId,
        settlementEngineParams,
        attestationHandler,
        ccipRouter,
        homeChainSelector,
        safe,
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
        ccipRouter: ccipRouter.address,
        homeChainSelector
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
      await expect(settlementEngine.execute(settlementStruct)).to.be.revertedWithCustomError(
        settlementEngine,
        'CollateralReturnFailed'
      )
    })

    it('should transfer the settlement amount to the liquidity provider', async function () {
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
