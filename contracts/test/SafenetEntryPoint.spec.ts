import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployEntryPoint, deployMintableERC20 } from '../deploy'
import { attestationToArgs, hashAttestation, RecordKind } from './utils/attestation'
import { createSafe, EMPTY_SAFE_TX, getSafeTxHash, SafeTxParameters, signSafeTx } from './utils/safe'

describe('SafenetEnrtyPoint', function () {
  async function fixture() {
    const [deployer, relayer, liquidityProvider, safeOwner, other] = await ethers.getSigners()

    const oneAddress = `0x${'00'.repeat(19)}01`
    const { chainId } = await ethers.provider.getNetwork()
    const { entryPoint, options } = await deployEntryPoint({
      relayer,
      attestationHandler: oneAddress,
      homeChainId: chainId,
      messenger: oneAddress
    })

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

    const safe = await createSafe({ owner: safeOwner })
    await deployer.sendTransaction({ to: safe, value: ethers.parseEther('1') })

    const hashAndSign = async (params: Partial<SafeTxParameters>) => {
      const safeTxParams = { ...EMPTY_SAFE_TX, ...params }
      const nonce = await safe.nonce()
      const safeTxHash = await getSafeTxHash(safe, { ...safeTxParams, nonce })
      const safeTx = {
        ...safeTxParams,
        safe,
        signatures: await signSafeTx(safeOwner, safe, { ...safeTxParams, nonce })
      }
      return { safeTx, safeTxHash }
    }

    return { relayer, liquidityProvider, safeOwner, other, entryPoint, options, tokens, recorder, safe, hashAndSign }
  }

  describe('constructor', function () {
    it('Should configure the entry point', async function () {
      const {
        entryPoint,
        options: { homeChainId, attestationHandler, messenger }
      } = await loadFixture(fixture)
      expect(await entryPoint.ATTESTATION_HANDLER()).to.equal(attestationHandler)
      expect(await entryPoint.ATTESTATION_DOMAIN()).to.equal(
        ethers.TypedDataEncoder.hashDomain({ chainId: homeChainId, verifyingContract: attestationHandler })
      )
      expect(await entryPoint.MESSENGER()).to.equal(messenger)
    })

    it('Should revert on invalid attestation handler address', async function () {
      const [relayer] = await ethers.getSigners()
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      const oneAddress = `0x${'00'.repeat(19)}01`
      await expect(SafenetEntryPoint.deploy(relayer, ethers.ZeroAddress, 1, oneAddress)).to.be.revertedWithCustomError(
        SafenetEntryPoint,
        'InvalidAttestationHandler'
      )
    })

    it('Should revert on invalid messenger address', async function () {
      const [relayer] = await ethers.getSigners()
      const SafenetEntryPoint = await ethers.getContractFactory('SafenetEntryPoint')
      const oneAddress = `0x${'00'.repeat(19)}01`
      await expect(SafenetEntryPoint.deploy(relayer, oneAddress, 1, ethers.ZeroAddress)).to.be.revertedWithCustomError(
        SafenetEntryPoint,
        'InvalidMessenger'
      )
    })
  })

  describe('executeSafenetAction', function () {
    it('Should execute a Safenet action', async function () {
      const { relayer, liquidityProvider, entryPoint, options, tokens, recorder, safe, hashAndSign } =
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
        entryPoint,
        timestamp,
        safeTxHash,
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
        .withArgs(await hashAttestation(options, attestation), await attestationToArgs(attestation))
    })

    it('Should revert if not called by the relayer', async function () {
      const { other, liquidityProvider, entryPoint, hashAndSign } = await loadFixture(fixture)

      const { safeTx } = await hashAndSign({})

      await expect(entryPoint.connect(other).executeSafenetAction(safeTx, [], [], [], liquidityProvider))
        .to.be.revertedWithCustomError(entryPoint, 'OwnableUnauthorizedAccount')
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
})
