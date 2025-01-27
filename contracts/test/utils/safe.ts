import type { AddressLike, BigNumberish, BytesLike, Signer, TypedDataDomain, TypedDataField } from 'ethers'
import { ethers } from 'hardhat'

import { deploySafe } from '../../deploy'
import { ISafe, SafenetGuard, SafenetSetup } from '../../typechain-types'

export enum Operation {
  Call = 0,
  DelegateCall = 1
}

export type SafeTx = {
  to: AddressLike
  value: BigNumberish
  data: BytesLike
  operation: Operation
  safeTxGas: BigNumberish
  baseGas: BigNumberish
  gasPrice: BigNumberish
  gasToken: AddressLike
  refundReceiver: AddressLike
  nonce: BigNumberish
}

export type SafeTxParameters = Omit<SafeTx, 'nonce'>

export type SignedSafeTx = SafeTxParameters & {
  signatures: BytesLike
}

export const EMPTY_SAFE_TX: SafeTxParameters = {
  to: ethers.ZeroAddress,
  value: 0,
  data: '0x',
  operation: Operation.Call,
  safeTxGas: 0,
  baseGas: 0,
  gasPrice: 0,
  gasToken: ethers.ZeroAddress,
  refundReceiver: ethers.ZeroAddress
}

export const GUARD_STORAGE_SLOT = '0x4a204f620c8c5ccdca3fd54d003badd85ba500436a431f0cbda4f558c93c34c8'

export async function execTransactionParameters(tx: SignedSafeTx): Promise<Parameters<ISafe['execTransaction']>> {
  return [
    await ethers.resolveAddress(tx.to),
    tx.value,
    tx.data,
    tx.operation,
    tx.safeTxGas,
    tx.baseGas,
    tx.gasPrice,
    await ethers.resolveAddress(tx.gasToken),
    await ethers.resolveAddress(tx.refundReceiver),
    tx.signatures
  ]
}

async function safeTx712Parameters(
  safe: AddressLike,
  tx: SafeTx
): Promise<[TypedDataDomain, Record<string, TypedDataField[]>, Record<string, unknown>]> {
  const { chainId } = await ethers.provider.getNetwork()
  return [
    {
      chainId,
      verifyingContract: await ethers.resolveAddress(safe)
    },
    {
      SafeTx: [
        { name: 'to', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'data', type: 'bytes' },
        { name: 'operation', type: 'uint8' },
        { name: 'safeTxGas', type: 'uint256' },
        { name: 'baseGas', type: 'uint256' },
        { name: 'gasPrice', type: 'uint256' },
        { name: 'gasToken', type: 'address' },
        { name: 'refundReceiver', type: 'address' },
        { name: 'nonce', type: 'uint256' }
      ]
    },
    {
      ...tx,
      to: await ethers.resolveAddress(tx.to),
      gasToken: await ethers.resolveAddress(tx.gasToken),
      refundReceiver: await ethers.resolveAddress(tx.refundReceiver)
    }
  ]
}

export async function getSafeTxHash(safe: AddressLike, tx: SafeTx): Promise<BytesLike> {
  return ethers.TypedDataEncoder.hash(...(await safeTx712Parameters(safe, tx)))
}

export async function signSafeTx(signer: Signer, safe: AddressLike, tx: SafeTx): Promise<BytesLike> {
  return await signer.signTypedData(...(await safeTx712Parameters(safe, tx)))
}

export async function preApprovedSignature(owner: AddressLike): Promise<BytesLike> {
  const ownerAddress = await ethers.resolveAddress(owner)
  return ethers.solidityPacked(['uint256', 'uint256', 'uint8'], [ownerAddress, 0, 1])
}

export type SafeCreationOptions = {
  owner: Signer
  guard?: SafenetGuard
  saltNonce?: BigNumberish
  safeModule?: AddressLike
  safenetSetup?: SafenetSetup
}

export async function createSafe({
  owner,
  guard,
  saltNonce,
  safeModule,
  safenetSetup
}: SafeCreationOptions): Promise<ISafe> {
  const { safe: singleton, safeProxyFactory } = await deploySafe()

  // Setup Safenet as part of the Safe creation
  const setupTo = safenetSetup?.target ?? ethers.ZeroAddress
  const setupData = safenetSetup?.interface.encodeFunctionData('optIn') ?? '0x'

  const initializer = singleton.interface.encodeFunctionData('setup', [
    [await owner.getAddress()],
    1,
    setupTo,
    setupData,
    ethers.ZeroAddress,
    ethers.ZeroAddress,
    0,
    ethers.ZeroAddress
  ])
  saltNonce = saltNonce ?? ethers.toBigInt(ethers.randomBytes(32))
  const safeAddress = await safeProxyFactory.createProxyWithNonce.staticCall(singleton, initializer, saltNonce)
  await safeProxyFactory.createProxyWithNonce(singleton, initializer, saltNonce)
  const safe = singleton.attach(safeAddress).connect(owner) as ISafe

  if (guard !== undefined && !safenetSetup) {
    await safe.execTransaction(
      ...(await execTransactionParameters({
        ...EMPTY_SAFE_TX,
        to: safe,
        data: safe.interface.encodeFunctionData('setGuard', [guard.target]),
        signatures: await preApprovedSignature(owner)
      }))
    )
  }
  if (safeModule !== undefined && !safenetSetup) {
    await safe.execTransaction(
      ...(await execTransactionParameters({
        ...EMPTY_SAFE_TX,
        to: safe,
        data: safe.interface.encodeFunctionData('enableModule', [safeModule]),
        signatures: await preApprovedSignature(owner)
      }))
    )
  }
  return safe
}
