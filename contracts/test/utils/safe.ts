import type { AddressLike, BigNumberish, BytesLike, Signer, TypedDataDomain, TypedDataField } from 'ethers'
import { ethers } from 'hardhat'

import { Safe, SafenetSetup, SafeProxyFactory } from '../../typechain-types'
import { sameHexString } from './strings'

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

export type WithSafeAddress<T> = T & {
  safe: string
}

export type SignedSafeTx = SafeTxParameters & {
  signatures: BytesLike
}

export type SignedSafeTxWithSafe = WithSafeAddress<SignedSafeTx>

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

export async function execTransactionParameters(tx: SignedSafeTx): Promise<Parameters<Safe['execTransaction']>> {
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
  chainId: bigint,
  safe: AddressLike,
  tx: SafeTx
): Promise<[TypedDataDomain, Record<string, TypedDataField[]>, Record<string, unknown>]> {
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

export async function getSafeTxHash(chainId: bigint, safe: AddressLike, tx: SafeTx): Promise<string> {
  return ethers.TypedDataEncoder.hash(...(await safeTx712Parameters(chainId, safe, tx)))
}

export async function signSafeTx(signer: Signer, safe: AddressLike, tx: SafeTx): Promise<string> {
  const signerChainId = (await signer.provider?.getNetwork?.())?.chainId
  if (!signerChainId) {
    throw new Error('Could not get signer chain id')
  }

  return await signer.signTypedData(...(await safeTx712Parameters(signerChainId, safe, tx)))
}

export async function preApprovedSignature(owner: AddressLike): Promise<string> {
  const ownerAddress = await ethers.resolveAddress(owner)
  return ethers.solidityPacked(['uint256', 'uint256', 'uint8'], [ownerAddress, 0, 1])
}

export async function getGuard(safe: Safe): Promise<string> {
  return ethers.getAddress(ethers.dataSlice(await safe.getStorageAt(GUARD_STORAGE_SLOT, 1), 12))
}

export const calculateProxyAddress = async (
  factory: SafeProxyFactory,
  singletonAddress: string,
  initializer: string,
  saltNonce: bigint
) => {
  const salt = ethers.solidityPackedKeccak256(
    ['bytes32', 'uint256'],
    [ethers.solidityPackedKeccak256(['bytes'], [initializer]), saltNonce]
  )
  const factoryAddress = await factory.getAddress()
  const proxyCreationCode = await factory.proxyCreationCode()

  const deploymentCode = ethers.solidityPacked(['bytes', 'uint256'], [proxyCreationCode, singletonAddress])
  return ethers.getCreate2Address(factoryAddress, salt, ethers.keccak256(deploymentCode))
}

export type SafeCreationOptions = {
  owner: Signer
  guard?: string
  saltNonce?: bigint
  safeModule?: string
  fallbackHandler?: string
  safenetSetup?: SafenetSetup
  safeProxyFactory: SafeProxyFactory
  singleton: Safe
}

export async function createSafe({
  owner,
  guard,
  saltNonce,
  safeModule,
  safenetSetup,
  fallbackHandler,
  safeProxyFactory,
  singleton
}: SafeCreationOptions): Promise<Safe> {
  // Setup Safenet as part of the Safe creation
  const setupTo = safenetSetup?.target ?? ethers.ZeroAddress
  const setupData = safenetSetup?.interface.encodeFunctionData('optIn') ?? '0x'
  const fallbackHandlerAddress = fallbackHandler ?? ethers.ZeroAddress
  const provider = singleton.runner?.provider
  if (!provider) {
    throw new Error('Provider not found')
  }

  const initializer = singleton.interface.encodeFunctionData('setup', [
    [await owner.getAddress()],
    1,
    setupTo,
    setupData,
    fallbackHandlerAddress,
    ethers.ZeroAddress,
    0,
    ethers.ZeroAddress
  ])
  saltNonce = saltNonce ?? ethers.toBigInt(ethers.randomBytes(32))

  // Calculate the address of the proxy
  // We calculate it offchain because a static call will revert if the proxy is already deployed
  const safeAddress = await calculateProxyAddress(
    safeProxyFactory,
    await singleton.getAddress(),
    initializer,
    saltNonce
  )
  // If the proxy is not deployed, we deploy it
  const contractCode = await provider.getCode(safeAddress)
  if (ethers.dataLength(contractCode) === 0) {
    await safeProxyFactory.createProxyWithNonce(singleton, initializer, saltNonce).then((tx) => tx.wait())
  }

  const safe = singleton.attach(safeAddress).connect(owner) as Safe

  if (guard !== undefined && !safenetSetup) {
    const currentGuard = await getGuard(safe)
    if (!sameHexString(currentGuard, guard)) {
      await safe
        .execTransaction(
          ...(await execTransactionParameters({
            ...EMPTY_SAFE_TX,
            to: safe,
            data: safe.interface.encodeFunctionData('setGuard', [guard]),
            signatures: await preApprovedSignature(owner)
          }))
        )
        .then((tx) => tx.wait())
    }
  }
  if (safeModule !== undefined && !safenetSetup) {
    const isModuleEnabled = await safe.isModuleEnabled(safeModule)
    if (!isModuleEnabled) {
      await safe
        .execTransaction(
          ...(await execTransactionParameters({
            ...EMPTY_SAFE_TX,
            to: safe,
            data: safe.interface.encodeFunctionData('enableModule', [safeModule]),
            signatures: await preApprovedSignature(owner)
          }))
        )
        .then((tx) => tx.wait())
    }
  }

  return safe
}
