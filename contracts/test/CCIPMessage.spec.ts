import { impersonateAccount, loadFixture, setBalance } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { keccak256 } from 'ethers'
import { ethers } from 'hardhat'

import { deployCCIPMessageReceiver, deployCCIPMessageSender } from '../deploy'
import { TestCCIPRouter } from '../typechain-types'
import { Client } from '../typechain-types/src/test/TestCCIPRouter'

describe('CCIPMessageSender', function () {
  async function fixture() {
    const { chainId } = await ethers.provider.getNetwork()
    const [_deployer, manager, other, safe] = await ethers.getSigners()

    const debitChains = [chainId, 2n]
    const debitChainSelectors = debitChains.map((chainId) => chainId * 10n)

    const TestCCIPRouter = await ethers.getContractFactory('TestCCIPRouter')
    const ccipRouter = (await TestCCIPRouter.deploy(manager, 1)) as unknown as TestCCIPRouter

    const ccipRouterAddress = await ccipRouter.getAddress()
    await impersonateAccount(ccipRouterAddress)
    await setBalance(ccipRouterAddress, ethers.parseEther('100'))
    const ccipRouterImpersonator = await ethers.getSigner(ccipRouterAddress)

    const { ccipMessageSender } = await deployCCIPMessageSender({
      router: await ccipRouter.getAddress(),
      chainIds: debitChains,
      chainSelectors: debitChainSelectors
    })

    const ccipMessageSenderAddress = await ccipMessageSender.getAddress()
    const { ccipMessageReceiver } = await deployCCIPMessageReceiver({
      router: await ccipRouter.getAddress(),
      messageSenders: [ccipMessageSenderAddress, ccipMessageSenderAddress],
      chainIds: debitChains,
      chainSelectors: debitChainSelectors
    })
    await impersonateAccount(ccipMessageSenderAddress)
    await setBalance(ccipMessageSenderAddress, ethers.parseEther('100'))
    const ccipMessageSenderAddressImpersonator = await ethers.getSigner(ccipMessageSenderAddress)

    const TestReceiverFactory = await ethers.getContractFactory('TestReceiver')
    const testReceiver = await TestReceiverFactory.deploy(ccipMessageReceiver)

    return {
      chainId,
      manager,
      safe,
      other,
      debitChains,
      debitChainSelectors,
      ccipRouter,
      ccipRouterImpersonator,
      ccipMessageSender,
      ccipMessageSenderAddressImpersonator,
      ccipMessageReceiver,
      testReceiver
    }
  }

  describe('Setup', function () {
    describe('CCIPMessageSender', function () {
      it('Should deploy contracts correctly', async function () {
        const { debitChains, debitChainSelectors, ccipRouter, ccipMessageSender } = await loadFixture(fixture)
        expect(await ccipMessageSender.ROUTER()).to.equal(ccipRouter)
        for (let i = 0; i < debitChains.length; i++) {
          expect(await ccipMessageSender.CHAIN_SELECTORS(debitChains[i])).to.equal(debitChainSelectors[i])
        }
      })

      it('Array length of chain id and selectors should be equal', async function () {
        const { debitChains, debitChainSelectors, ccipRouter } = await loadFixture(fixture)
        const CCIPMessageSenderFactory = await ethers.getContractFactory('CCIPMessageSender')
        await expect(
          CCIPMessageSenderFactory.deploy(ccipRouter, debitChains, debitChainSelectors.slice(1))
        ).to.be.revertedWithCustomError(CCIPMessageSenderFactory, 'ChainArrayLengthMismatch')
      })
    })

    describe('CCIPMessageReceiver', function () {
      it('Should deploy contracts correctly', async function () {
        const { debitChains, debitChainSelectors, ccipRouter, ccipMessageSender, ccipMessageReceiver } =
          await loadFixture(fixture)
        expect(await ccipMessageReceiver.getRouter()).to.equal(ccipRouter)
        for (let i = 0; i < debitChains.length; i++) {
          expect(await ccipMessageReceiver.MESSAGE_SENDERS(debitChainSelectors[i])).to.equal(ccipMessageSender)
          expect(await ccipMessageReceiver.CHAIN_SELECTORS(debitChains[i])).to.equal(debitChainSelectors[i])
          expect(await ccipMessageReceiver.CHAIN_IDS(debitChainSelectors[i])).to.equal(debitChains[i])
        }
      })

      it('Array length of message senders, chain id and selectors should be equal', async function () {
        const { debitChains, debitChainSelectors, ccipRouter, ccipMessageSender } = await loadFixture(fixture)
        const CCIPMessageReceiverFactory = await ethers.getContractFactory('CCIPMessageReceiver')
        await expect(
          CCIPMessageReceiverFactory.deploy(ccipRouter, [ccipMessageSender], debitChains, debitChainSelectors)
        ).to.be.revertedWithCustomError(CCIPMessageReceiverFactory, 'ArrayLengthMismatch')
        await expect(
          CCIPMessageReceiverFactory.deploy(
            ccipRouter,
            [ccipMessageSender, ccipMessageSender],
            debitChains,
            debitChainSelectors.slice(1)
          )
        ).to.be.revertedWithCustomError(CCIPMessageReceiverFactory, 'ArrayLengthMismatch')
        await expect(
          CCIPMessageReceiverFactory.deploy(
            ccipRouter,
            [ccipMessageSender, ccipMessageSender],
            debitChains.slice(1),
            debitChainSelectors
          )
        ).to.be.revertedWithCustomError(CCIPMessageReceiverFactory, 'ArrayLengthMismatch')
      })
    })
  })

  describe('CCIPMessageSender:getMessageFee', function () {
    it('Should return the fee correctly from the router', async function () {
      const { chainId, ccipMessageSender, ccipRouter } = await loadFixture(fixture)
      const to = await ethers.resolveAddress(await ethers.hexlify(ethers.randomBytes(20)))
      const data = ethers.hexlify(ethers.randomBytes(32))
      const ccipMessage: Client.EVM2AnyMessageStruct = {
        receiver: to,
        data: data,
        tokenAmounts: [],
        extraArgs: '0x',
        feeToken: ethers.ZeroAddress
      }
      expect(await ccipMessageSender.getMessageFee(chainId + 1n, to, data)).to.equal(
        await ccipRouter.getFee(chainId + 1n, ccipMessage)
      )
    })

    it('Should return zero if the chain is current chain', async function () {
      const { chainId, ccipMessageSender } = await loadFixture(fixture)
      const to = await ethers.resolveAddress(await ethers.hexlify(ethers.randomBytes(20)))
      const data = ethers.hexlify(ethers.randomBytes(32))
      expect(await ccipMessageSender.getMessageFee(chainId, to, data)).to.equal(0)
    })
  })

  describe('CCIP Send & Receive', function () {
    it('Should send the hash correctly', async function () {
      const { other, debitChains, ccipMessageSender, ccipMessageReceiver, testReceiver } = await loadFixture(fixture)
      const testReceiverAddr = await testReceiver.getAddress()
      const hashA = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [ethers.hexlify(ethers.randomBytes(32))])
      const dataA = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'bytes'], [testReceiverAddr, hashA])
      const hashB = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [ethers.hexlify(ethers.randomBytes(32))])
      const dataB = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'bytes'], [testReceiverAddr, hashB])
      const to = await ccipMessageReceiver.getAddress()

      // Local Message
      await ccipMessageSender.connect(other).sendMessage(debitChains[0], to, dataA)
      let indexHash = await testReceiver.calculateIndexHash(debitChains[0], other, 1)
      expect(await testReceiver.hashes(indexHash)).to.equal(hashA)

      // Cross Chain Message
      await ccipMessageSender.connect(other).sendMessage(debitChains[1], to, dataB)
      indexHash = await testReceiver.calculateIndexHash(debitChains[1], other, 1)
      expect(await testReceiver.hashes(indexHash)).to.equal(hashB)
    })

    it('Should emit all required events', async function () {
      const { other, debitChains, debitChainSelectors, ccipMessageSender, ccipMessageReceiver, testReceiver } =
        await loadFixture(fixture)
      const testReceiverAddr = await testReceiver.getAddress()
      const hashA = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [ethers.hexlify(ethers.randomBytes(32))])
      const dataA = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'bytes'], [testReceiverAddr, hashA])
      const hashB = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [ethers.hexlify(ethers.randomBytes(32))])
      const dataB = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'bytes'], [testReceiverAddr, hashB])
      const to = await ccipMessageReceiver.getAddress()

      // Local Message
      await expect(ccipMessageSender.connect(other).sendMessage(debitChains[0], to, dataA))
        .to.emit(ccipMessageSender, 'LocalMessageSent')
        .withArgs(ethers.AbiCoder.defaultAbiCoder().encode(['address'], [to]))
        .to.emit(testReceiver, 'MessageProcessed')
        .withArgs(hashA)

      // Cross Chain Message
      await expect(ccipMessageSender.connect(other).sendMessage(debitChains[1], to, dataB))
        .to.emit(ccipMessageSender, 'CrossChainMessageSent')
        .withArgs(keccak256(ethers.AbiCoder.defaultAbiCoder().encode(['uint64'], [debitChainSelectors[1]])))
        .to.emit(testReceiver, 'MessageProcessed')
        .withArgs(hashB)
    })

    it('Should only accept messages from trusted sender when called locally', async function () {
      const { other, debitChains, ccipMessageReceiver } = await loadFixture(fixture)
      const data = '0x'
      const to = await ccipMessageReceiver.getAddress()

      await expect(
        ccipMessageReceiver.connect(other).receiveMessage(debitChains[0], to, data)
      ).to.be.revertedWithCustomError(ccipMessageReceiver, 'InvalidSender')
    })

    it('Should only accept messages supposed to be received by the receiver when called locally', async function () {
      const { debitChains, ccipMessageSenderAddressImpersonator, ccipMessageReceiver } = await loadFixture(fixture)
      const data = '0x'
      const to = await ethers.resolveAddress(await ethers.hexlify(ethers.randomBytes(20)))

      await expect(
        ccipMessageReceiver.connect(ccipMessageSenderAddressImpersonator).receiveMessage(debitChains[0], to, data)
      )
        .to.be.revertedWithCustomError(ccipMessageReceiver, 'InvalidFromAddress')
        .withArgs(to)
    })

    it('Should only accept messages from trusted sender when called cross chain through CCIP Router', async function () {
      const { other, debitChainSelectors, ccipRouterImpersonator, ccipMessageReceiver, testReceiver } =
        await loadFixture(fixture)
      const testReceiverAddr = await testReceiver.getAddress()
      const hash = ethers.AbiCoder.defaultAbiCoder().encode(['bytes32'], [ethers.hexlify(ethers.randomBytes(32))])
      const toAndHash = ethers.AbiCoder.defaultAbiCoder().encode(['address', 'bytes'], [testReceiverAddr, hash])
      const data = ethers.AbiCoder.defaultAbiCoder().encode(['bytes', 'address'], [toAndHash, other.address])

      const ccipMessage = {
        messageId: ethers.ZeroHash,
        sourceChainSelector: debitChainSelectors[1],
        sender: ethers.AbiCoder.defaultAbiCoder().encode(['address'], [other.address]),
        data: data,
        destTokenAmounts: []
      }

      await expect(
        ccipMessageReceiver.connect(ccipRouterImpersonator).ccipReceive(ccipMessage)
      ).to.be.revertedWithCustomError(ccipMessageReceiver, 'InvalidSender')
    })
  })
})
