import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import type { BytesLike, ContractTransactionResponse, EventLog } from 'ethers'
import { ethers } from 'hardhat'

import {
  deployAttestationHandler,
  deployEntryPoint,
  deployLocalMessageReceiver,
  deployLocalMessageSender,
  deployMintableERC20,
  deployUserGuaranteesHandler,
  deploySafeContracts
} from './deploy'
import { attestationToArgs, hashAttestation, RecordKind } from './utils/attestation'
import { createSafe, EMPTY_SAFE_TX, getSafeTxHash, SafeTxParameters, signSafeTx } from './utils/safe'

describe('SafenetEntryPoint', function () {
  async function fixture() {
    const [deployer, owner, relayer, liquidityProvider, safeOwner, other] = await ethers.getSigners()

    const TestProtocolGuarantee = await ethers.getContractFactory('TestProtocolGuarantee')
    const protocolGuarantees = await TestProtocolGuarantee.deploy()

    const { userGuaranteesHandler } = await deployUserGuaranteesHandler({
      owner: owner.address
    })

    const { messageSender } = await deployLocalMessageSender({})
    const { messageReceiver } = await deployLocalMessageReceiver({ messageSender: await messageSender.getAddress() })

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

    const { chainId } = await ethers.provider.getNetwork()
    const { entryPoint } = await deployEntryPoint({
      relayer: relayer.address,
      attestationHandler: await attestationHandler.getAddress(),
      homeChainId: chainId,
      messageSender: await messageSender.getAddress(),
      messageReceiver: await messageReceiver.getAddress()
    })

    await attestationHandler.connect(owner).scheduleMessageReceiverUpdate(messageReceiver)
    await attestationHandler.connect(owner).scheduleEntryPointUpdate(chainId, entryPoint)
    await time.increase(delay)
    await attestationHandler.finalizeMessageReceiverUpdate()
    await attestationHandler.finalizeEntryPointUpdate(chainId)

    const domain = { homeChainId: chainId, attestationHandler }

    const tokens = await Promise.all(
      ['TOK0', 'TOK1'].map(async (symbol) => {
        const { token } = await deployMintableERC20({ symbol })
        await token.mint(liquidityProvider, ethers.parseEther('100'))
        await token.connect(liquidityProvider).approve(entryPoint, ethers.MaxUint256)
        return token
      })
    )

    const TestRecorder = await ethers.getContractFactory('TestRecorder')
    const recorder = await TestRecorder.deploy()

    const { safeProxyFactory, safe: safeSingleton } = await deploySafeContracts()
    const safe = await createSafe({ owner: safeOwner, safeProxyFactory, singleton: safeSingleton })
    await deployer.sendTransaction({ to: safe, value: ethers.parseEther('1') })

    const hashAndSign = async (params: Partial<SafeTxParameters>) => {
      const safeTxParams = { ...EMPTY_SAFE_TX, ...params }
      const nonce = await safe.nonce()
      const safeTxHash = await getSafeTxHash(chainId, safe, { ...safeTxParams, nonce })
      const safeTx = {
        ...safeTxParams,
        safe,
        signatures: await signSafeTx(safeOwner, safe, { ...safeTxParams, nonce })
      }
      return { safeTx, safeTxHash }
    }

    const attestationHashForTransaction = async (transaction: ContractTransactionResponse) => {
      const receipt = await transaction.wait()
      const [
        {
          args: [attestationHash]
        }
      ] = receipt!.logs
        // eslint-disable-next-line no-prototype-builtins
        .filter((log): log is EventLog => log.hasOwnProperty('interface'))
        .filter((log) => log.eventName === 'SafenetAttestation')
      return attestationHash as BytesLike
    }

    return {
      chainId,
      deployer,
      relayer,
      liquidityProvider,
      safeOwner,
      other,
      attestationHandler,
      messageSender,
      messageReceiver,
      entryPoint,
      domain,
      tokens,
      recorder,
      safe,
      hashAndSign,
      attestationHashForTransaction
    }
  }

  describe('constructor', function () {
    it('Should configure the entrypoint', async function () {
      const { chainId, relayer, attestationHandler, messageReceiver, messageSender, entryPoint } =
        await loadFixture(fixture)
      expect(await entryPoint.RELAYER()).to.equal(await relayer.getAddress())
      expect(await entryPoint.ATTESTATION_HANDLER()).to.equal(await attestationHandler.getAddress())
      expect(await entryPoint.ATTESTATION_DOMAIN()).to.equal(
        ethers.TypedDataEncoder.hashDomain({
          chainId: chainId,
          verifyingContract: await attestationHandler.getAddress()
        })
      )
      expect(await entryPoint.MESSAGE_SENDER()).to.equal(await messageSender.getAddress())
      expect(await entryPoint.HOME_CHAIN_MESSAGE_RECEIVER()).to.equal(await messageReceiver.getAddress())
    })

    it('Should revert on invalid relayer address', async function () {
      const { chainId, attestationHandler, messageSender, messageReceiver } = await loadFixture(fixture)
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      await expect(
        SafenetEntryPoint.deploy(ethers.ZeroAddress, attestationHandler, chainId, messageSender, messageReceiver)
      ).to.be.revertedWithCustomError(SafenetEntryPoint, 'InvalidRelayer')
    })

    it('Should revert on invalid attestation handler address', async function () {
      const { chainId, relayer, messageReceiver, messageSender } = await loadFixture(fixture)
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      await expect(
        SafenetEntryPoint.deploy(relayer, ethers.ZeroAddress, chainId, messageSender, messageReceiver)
      ).to.be.revertedWithCustomError(SafenetEntryPoint, 'InvalidAttestationHandler')
    })

    it('Should revert on invalid home chain id', async function () {
      const { relayer, attestationHandler, messageReceiver, messageSender } = await loadFixture(fixture)
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      await expect(
        SafenetEntryPoint.deploy(relayer, attestationHandler, 0, messageSender, messageReceiver)
      ).to.be.revertedWithCustomError(SafenetEntryPoint, 'InvalidHomeChainId')
    })

    it('Should revert on invalid messenger sender address', async function () {
      const { chainId, relayer, attestationHandler, messageReceiver } = await loadFixture(fixture)
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      await expect(
        SafenetEntryPoint.deploy(relayer, attestationHandler, chainId, ethers.ZeroAddress, messageReceiver)
      ).to.be.revertedWithCustomError(SafenetEntryPoint, 'InvalidMessageSender')
    })

    it('Should revert on invalid messenger receiver address', async function () {
      const { chainId, relayer, attestationHandler, messageSender } = await loadFixture(fixture)
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      await expect(
        SafenetEntryPoint.deploy(relayer, attestationHandler, chainId, messageSender, ethers.ZeroAddress)
      ).to.be.revertedWithCustomError(SafenetEntryPoint, 'InvalidHomeChainMessageReceiver')
    })
  })

  describe('executeSafenetAction', function () {
    it('Should execute a Safenet action', async function () {
      const { relayer, liquidityProvider, entryPoint, domain, tokens, recorder, safe, hashAndSign } =
        await loadFixture(fixture)

      const { safeTx, safeTxHash } = await hashAndSign({})
      const { chainId } = await ethers.provider.getNetwork()
      const spends = tokens.map((token, i) => ({ token, amount: ethers.parseEther(`${i + 1}`) }))
      const debits = tokens.map((token, i) => ({
        chainId,
        safe,
        token,
        amount: ethers.parseEther(`${i + 1}`),
        feeBeneficiary: ethers.ZeroAddress,
        feeAmount: 0
      }))
      const records = [
        { kind: RecordKind.DATA, recorder, data: '0x010203' },
        { kind: RecordKind.PRE, recorder, data: '0x040506' },
        { kind: RecordKind.POST, recorder, data: '0x070809' },
        { kind: RecordKind.PRE, recorder, data: '0x0a0b0c' }
      ]

      const timestamp = (await time.latest()) + 12
      const attestation = {
        chainId,
        entryPoint,
        safe,
        timestamp,
        safeTxHash,
        liquidityProvider,
        spends,
        debits,
        records: [
          { kind: RecordKind.DATA, recorder, data: '0x010203' },
          { kind: RecordKind.PRE, recorder, data: '0x00060504' },
          { kind: RecordKind.POST, recorder, data: '0x02090807' },
          { kind: RecordKind.PRE, recorder, data: '0x010c0b0a' }
        ]
      }

      await time.setNextBlockTimestamp(timestamp)
      await expect(entryPoint.connect(relayer).executeSafenetAction(safeTx, spends, debits, records, liquidityProvider))
        .to.emit(tokens[0], 'Transfer')
        .withArgs(liquidityProvider.address, await safe.getAddress(), ethers.parseEther('1'))
        .to.emit(tokens[1], 'Transfer')
        .withArgs(liquidityProvider.address, await safe.getAddress(), ethers.parseEther('2'))
        .to.emit(entryPoint, 'SafenetAttestation')
        .withArgs(await hashAttestation(domain, attestation), await attestationToArgs(attestation))
    })

    it('Should revert if not called by the relayer', async function () {
      const { other, liquidityProvider, entryPoint, hashAndSign } = await loadFixture(fixture)

      const { safeTx } = await hashAndSign({})

      await expect(entryPoint.connect(other).executeSafenetAction(safeTx, [], [], [], liquidityProvider))
        .to.be.revertedWithCustomError(entryPoint, 'UnauthorizedCaller')
        .withArgs(other.address)
    })

    it('Should revert if the Safe transaction fails', async function () {
      const { relayer, entryPoint, hashAndSign } = await loadFixture(fixture)

      const TestReverter = await ethers.getContractFactory('TestReverter')
      const reverter = await TestReverter.deploy()

      const { safeTx, safeTxHash } = await hashAndSign({
        to: reverter,
        data: reverter.interface.encodeFunctionData('doRevert'),
        safeTxGas: 1
      })

      await expect(entryPoint.connect(relayer).executeSafenetAction(safeTx, [], [], [], ethers.ZeroAddress))
        .to.be.revertedWithCustomError(entryPoint, 'SafeTransactionReverted')
        .withArgs(safeTxHash)
    })

    it('Should revert if the Safe transaction reverts', async function () {
      const { relayer, entryPoint, hashAndSign } = await loadFixture(fixture)

      const TestReverter = await ethers.getContractFactory('TestReverter')
      const reverter = await TestReverter.deploy()

      const { safeTx, safeTxHash } = await hashAndSign({
        to: reverter,
        data: reverter.interface.encodeFunctionData('doRevert')
      })

      await expect(entryPoint.connect(relayer).executeSafenetAction(safeTx, [], [], [], ethers.ZeroAddress))
        .to.be.revertedWithCustomError(entryPoint, 'SafeTransactionReverted')
        .withArgs(safeTxHash)
    })
  })

  describe('sendAttestation', function () {
    it('Should send an attestation to the handler', async function () {
      const { relayer, liquidityProvider, attestationHandler, entryPoint, hashAndSign, attestationHashForTransaction } =
        await loadFixture(fixture)

      const { safeTx } = await hashAndSign({})

      const execution = await entryPoint.connect(relayer).executeSafenetAction(safeTx, [], [], [], liquidityProvider)
      const attestationHash = await attestationHashForTransaction(execution)

      await entryPoint.sendAttestation(attestationHash)
      expect(await attestationHandler.attestationRecorded(attestationHash)).to.be.true
    })

    it('Should revert for non-recorded attestations', async function () {
      const { entryPoint } = await loadFixture(fixture)

      await expect(entryPoint.sendAttestation(ethers.ZeroHash)).to.be.revertedWithCustomError(
        entryPoint,
        'AttestationNotFound'
      )
    })

    it('Should revert for insufficient message fee', async function () {
      const {
        deployer,
        relayer,
        liquidityProvider,
        messageSender,
        entryPoint,
        hashAndSign,
        attestationHashForTransaction
      } = await loadFixture(fixture)

      const { safeTx } = await hashAndSign({})

      const execution = await entryPoint.connect(relayer).executeSafenetAction(safeTx, [], [], [], liquidityProvider)
      const attestationHash = await attestationHashForTransaction(execution)

      await messageSender.connect(deployer).setMessageFee(1)

      await expect(entryPoint.sendAttestation(attestationHash))
        .to.be.revertedWithCustomError(entryPoint, 'InsufficientMessageFee')
        .withArgs(1)
    })
  })
})
