import { loadFixture, time } from '@nomicfoundation/hardhat-network-helpers'
import type { Contract, Signer } from 'ethers'
import { ethers } from 'hardhat'

import { deployGuard, deploySafeContracts } from './deploy'
import {
  createSafe,
  execTransactionParameters,
  getSafeTxHash,
  Operation,
  SignedSafeTx,
  EMPTY_SAFE_TX,
  signSafeTx,
  preApprovedSignature,
  SafeTxParameters
} from './utils/safe'

describe('Guard [@bench]', function () {
  async function fixture() {
    const [deployer, owner, guarantor, relayer] = await ethers.getSigners()
    const chainId = (await ethers.provider.getNetwork()).chainId

    const {
      guard,
      options: { delay }
    } = await deployGuard({
      owner: owner.address
    })

    await guard.connect(owner).setGuarantor(guarantor)

    const { safeProxyFactory, safe: safeSingleton } = await deploySafeContracts()
    const safe = await createSafe({
      owner,
      guard: await guard.getAddress(),
      safeProxyFactory,
      singleton: safeSingleton
    })
    await deployer.sendTransaction({ to: safe, value: ethers.parseEther('1') })

    const tx = {
      ...EMPTY_SAFE_TX,
      to: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE',
      value: ethers.parseEther('0.1'),
      signatures: '0x'
    } as SafeTxParameters

    // Send a small amount of ETH to the target address. This ensures that the account is created to amortize gas costs
    // in the benchmark.
    await deployer.sendTransaction({ to: tx.to, value: 1 })

    const nonce = await safe.nonce()
    const ownerSignature = await signSafeTx(owner, safe, { ...tx, nonce })
    const guarantorSignature = await signSafeTx(guarantor, safe, { ...tx, nonce })
    const preApproveTx = {
      ...EMPTY_SAFE_TX,
      to: guard,
      value: 0,
      data: guard.interface.encodeFunctionData('approveTxWithDelay', [
        await getSafeTxHash(chainId, safe, { ...tx, nonce: nonce + 1n })
      ]),
      operation: Operation.Call,
      signatures: await preApprovedSignature(owner)
    }

    const logSafeTxGas = async (label: string, tx: SignedSafeTx, from: Signer = relayer) => {
      const transaction = await (safe.connect(from) as unknown as Contract).execTransaction(
        ...(await execTransactionParameters(tx))
      )
      const receipt = await transaction.wait()
      // eslint-disable-next-line no-console
      console.log(`      ⛽ ${label.padEnd(12)}`, receipt.gasUsed)
    }

    return { owner, guarantor, delay, logSafeTxGas, tx, ownerSignature, guarantorSignature, preApproveTx }
  }

  it('co-signed', async function () {
    const { logSafeTxGas, tx, ownerSignature, guarantorSignature } = await loadFixture(fixture)
    await logSafeTxGas('execution', {
      ...tx,
      signatures: ethers.concat([ownerSignature, guarantorSignature])
    })
  })

  it('tx.origin', async function () {
    const { guarantor, logSafeTxGas, tx, ownerSignature } = await loadFixture(fixture)
    await logSafeTxGas('execution', { ...tx, signatures: ownerSignature }, guarantor)
  })

  it('pre-approved', async function () {
    const { owner, delay, logSafeTxGas, tx, preApproveTx } = await loadFixture(fixture)
    await logSafeTxGas('pre-approval', preApproveTx, owner)
    await time.increase(delay)
    await logSafeTxGas('execution', { ...tx, signatures: await preApprovedSignature(owner) }, owner)
  })
})
