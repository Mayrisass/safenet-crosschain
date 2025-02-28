import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import { expect } from 'chai'
import { ethers } from 'hardhat'

import { deployGuard, deploySafeContracts } from './deploy'
import {
  createSafe,
  EMPTY_SAFE_TX,
  execTransactionParameters,
  getSafeTxHash,
  Operation,
  preApprovedSignature,
  signSafeTx
} from './utils/safe'

describe('SafenetGuard', function () {
  async function fixture() {
    const [deployer, owner, guarantor, entryPoint, other] = await ethers.getSigners()

    const {
      guard,
      options: { delay }
    } = await deployGuard({ owner: owner.address })

    await guard.connect(owner).setGuarantor(guarantor)

    await guard.connect(owner).setEntryPoint(entryPoint)

    const { safeProxyFactory, safe: safeSingleton } = await deploySafeContracts()
    const safe = await createSafe({
      owner,
      guard: await guard.getAddress(),
      saltNonce: BigInt(0xbeef),
      safeProxyFactory,
      singleton: safeSingleton
    })
    await deployer.sendTransaction({ to: safe, value: ethers.parseEther('1') })

    const tx = {
      ...EMPTY_SAFE_TX,
      to: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
      value: ethers.parseEther('0.1')
    }

    return { owner, guarantor, entryPoint, other, guard, safe, delay, tx }
  }

  describe('constructor', function () {
    it('Should set the delay', async function () {
      const { guard, delay } = await loadFixture(fixture)
      expect(await guard.DELAY()).to.equal(delay)
    })
  })

  describe('checkTransaction', function () {
    it('Should allow transactions co-signed by the guarantor', async function () {
      const { guarantor, owner, safe, tx } = await loadFixture(fixture)

      await expect(
        safe.execTransaction(
          ...(await execTransactionParameters({
            ...tx,
            signatures: ethers.concat([
              await preApprovedSignature(owner),
              await signSafeTx(guarantor, safe, { ...tx, nonce: await safe.nonce() })
            ])
          }))
        )
      ).to.be.not.be.reverted
    })

    it('Should allow transactions relayed by the guarantor', async function () {
      const { guarantor, owner, safe, tx } = await loadFixture(fixture)

      const signatures = await signSafeTx(owner, safe, { ...tx, nonce: await safe.nonce() })
      await expect(
        safe.connect(guarantor).execTransaction(
          ...(await execTransactionParameters({
            ...tx,
            signatures
          }))
        )
      ).to.be.not.be.reverted
    })

    it('Should allow transactions relayed by the entryPoint', async function () {
      const { entryPoint, owner, safe, tx } = await loadFixture(fixture)

      const signatures = await signSafeTx(owner, safe, { ...tx, nonce: await safe.nonce() })
      await expect(
        safe.connect(entryPoint).execTransaction(
          ...(await execTransactionParameters({
            ...tx,
            signatures
          }))
        )
      ).to.be.not.be.reverted
    })

    it('Should allow scheduled transactions without a co-signature', async function () {
      const { owner, guard, safe, delay, tx } = await loadFixture(fixture)
      const { chainId } = await ethers.provider.getNetwork()

      const scheduledTxHash = await getSafeTxHash(chainId, safe, {
        ...tx,
        nonce: (await safe.nonce()) + 1n
      })

      await safe.execTransaction(
        ...(await execTransactionParameters({
          ...EMPTY_SAFE_TX,
          to: guard,
          value: 0,
          data: guard.interface.encodeFunctionData('approveTxWithDelay', [scheduledTxHash]),
          operation: Operation.Call,
          signatures: await preApprovedSignature(owner)
        }))
      )

      const scheduledTx = {
        ...tx,
        signatures: await preApprovedSignature(owner)
      }

      await expect(
        safe.execTransaction(...(await execTransactionParameters(scheduledTx)))
      ).to.be.revertedWithCustomError(guard, 'NotApproved')

      await time.increase(delay)
      await expect(safe.execTransaction(...(await execTransactionParameters(scheduledTx)))).to.not.be.reverted
    })

    it('Should allow all transaction when no guarantor is set', async function () {
      const { owner, guard, safe, tx } = await loadFixture(fixture)

      await guard.connect(owner).setGuarantor(ethers.ZeroAddress)
      await expect(
        safe.execTransaction(
          ...(await execTransactionParameters({ ...tx, signatures: await preApprovedSignature(owner) }))
        )
      ).to.not.be.reverted
    })

    it('Should revert on invalid signatures', async function () {
      const { guard, owner, safe, tx } = await loadFixture(fixture)

      await expect(
        safe.execTransaction(
          ...(await execTransactionParameters({
            ...tx,
            signatures: ethers.concat([
              await preApprovedSignature(owner),
              `0x${'00'.repeat(65)}` // Invalid signature
            ])
          }))
        )
      ).to.be.revertedWithCustomError(guard, 'NotApproved')
    })

    it('Should revert if the transaction is not approved by the guarantor', async function () {
      const { other, guard, owner, safe, tx } = await loadFixture(fixture)

      await expect(
        safe.execTransaction(
          ...(await execTransactionParameters({
            ...tx,
            signatures: ethers.concat([
              await preApprovedSignature(owner),
              await signSafeTx(other, safe, { ...tx, nonce: await safe.nonce() })
            ])
          }))
        )
      ).to.be.revertedWithCustomError(guard, 'NotApproved')
    })
  })

  describe('setGuarantor', function () {
    it('Should set the guarantor in the initial state correctly', async function () {
      const { guard, guarantor } = await loadFixture(fixture)
      expect(await guard.guarantor()).to.equal(guarantor.address)
    })

    it('Should allow changing the guarantor', async function () {
      const { guard, owner, other } = await loadFixture(fixture)
      await guard.connect(owner).setGuarantor(other)
      expect(await guard.guarantor()).to.equal(other.address)
    })

    it('Should emit an event indicated a new guarantor', async function () {
      const { guard, owner, other } = await loadFixture(fixture)
      await expect(guard.connect(owner).setGuarantor(other)).to.emit(guard, 'GuarantorSet').withArgs(other.address)
    })

    it('Should revert if not called by the owner', async function () {
      const { guard, other } = await loadFixture(fixture)
      await expect(guard.connect(other).setGuarantor(other)).to.be.revertedWithCustomError(
        guard,
        'OwnableUnauthorizedAccount'
      )
    })
  })

  describe('setEntryPoint', function () {
    it('Should set the entrypoint in the initial state correctly', async function () {
      const { guard, entryPoint } = await loadFixture(fixture)
      expect(await guard.entryPoint()).to.equal(entryPoint.address)
    })

    it('Should allow changing the entrypoint', async function () {
      const { guard, owner, other } = await loadFixture(fixture)
      await guard.connect(owner).setEntryPoint(other)
      expect(await guard.entryPoint()).to.equal(other)
    })

    it('Should emit an event indicated a new entrypoint', async function () {
      const { guard, owner, other } = await loadFixture(fixture)
      await expect(guard.connect(owner).setEntryPoint(other)).to.emit(guard, 'EntryPointSet').withArgs(other.address)
    })

    it('Should revert if not called by the owner', async function () {
      const { guard, other } = await loadFixture(fixture)
      await expect(guard.connect(other).setEntryPoint(other)).to.be.revertedWithCustomError(
        guard,
        'OwnableUnauthorizedAccount'
      )
    })
  })
})
