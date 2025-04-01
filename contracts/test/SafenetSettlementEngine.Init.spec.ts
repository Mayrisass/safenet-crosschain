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

describe('SafenetSettlementEngine - Init', function () {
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
          status: SettlementState.INITIALIZED,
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
})
