import type { Contract } from 'ethers'
import { ethers } from 'hardhat'

import { deployGuard, deployMintableERC20, deploySafe } from '../../deploy'

const { E2E_GUARD_DELAY, E2E_PROCESSOR_PRIVATE_KEY, E2E_GUARANTOR_ADDRESS } = process.env

async function main() {
  const [deployer] = await ethers.getSigners()
  const processor = E2E_PROCESSOR_PRIVATE_KEY ? new ethers.Wallet(E2E_PROCESSOR_PRIVATE_KEY, ethers.provider) : deployer
  const guarantor = E2E_GUARANTOR_ADDRESS ?? (await processor.getAddress())

  const { safeL2, compatibilityFallbackHandler, safeProxyFactory } = await deploySafe()
  console.log(`SafeL2 deployed at ${safeL2.target}`)

  const initializer = safeL2.interface.encodeFunctionData('setup', [
    [processor.address],
    1,
    ethers.ZeroAddress,
    '0x',
    compatibilityFallbackHandler.target,
    ethers.ZeroAddress,
    0,
    ethers.ZeroAddress
  ])
  const saltNonce = 0
  const processorSafeAddress = ethers.getCreate2Address(
    await safeProxyFactory.getAddress(),
    ethers.solidityPackedKeccak256(['bytes32', 'uint256'], [ethers.keccak256(initializer), saltNonce]),
    ethers.solidityPackedKeccak256(
      ['bytes', 'uint256'],
      [await safeProxyFactory.proxyCreationCode(), await safeL2.getAddress()]
    )
  )
  const processorSafeCode = await ethers.provider.getCode(processorSafeAddress)
  if (ethers.dataLength(processorSafeCode) === 0) {
    const processorSafeCreation = await safeProxyFactory.createProxyWithNonce(safeL2, initializer, saltNonce)
    await processorSafeCreation.wait()
  }
  const processorSafe = safeL2.attach(processorSafeAddress).connect(processor) as Contract
  console.log(`processor Safe deployed at ${processorSafeAddress}`)

  const { guard } = await deployGuard({
    manager: processorSafe,
    delay: E2E_GUARD_DELAY
  })
  console.log(`Guard deployed at ${guard.target}`)

  const setGuarantor = await processorSafe.execTransaction(
    guard.target,
    0,
    guard.interface.encodeFunctionData('setGuarantor', [guarantor]),
    0,
    0,
    0,
    0,
    ethers.ZeroAddress,
    ethers.ZeroAddress,
    ethers.solidityPacked(['uint256', 'uint256', 'uint8'], [processor.address, 0, 1])
  )
  await setGuarantor.wait()
  console.log(`Guarantor set to ${guarantor}`)

  for (const [symbol, decimals] of [
    ['USDC', 6],
    ['DAI', 18]
  ] as const) {
    const { token } = await deployMintableERC20({ symbol, decimals })
    console.log(`${symbol} deployed at ${token.target}`)
    const minting = await token.mint(processorSafe, ethers.parseUnits('100000.0', decimals))
    await minting.wait()
    const balance = ethers.formatUnits(await token.balanceOf(processorSafe), decimals)
    console.log(`processor Safe ${processorSafeAddress} funded with ${balance} ${symbol}`)
  }
}

main().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
