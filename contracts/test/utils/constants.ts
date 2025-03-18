import { ethers } from 'hardhat'

import { RecordKind } from './attestation'

const oneETH = 10n ** 18n

/**
 * Function to create a random address.
 * @returns A random address.
 */
export function randomAddress(): string | Promise<string> {
  return ethers.getAddress(ethers.hexlify(ethers.randomBytes(20)))
}

// For the MVP, this can only be a single token.
const spendToken = randomAddress()

export const spends = [
  {
    token: spendToken,
    amount: oneETH
  },
  {
    token: spendToken,
    amount: oneETH
  }
]

export const debits = [
  {
    chainId: 1n,
    safe: randomAddress(),
    token: randomAddress(),
    amount: oneETH,
    feeBeneficiary: randomAddress(),
    feeAmount: oneETH
  },
  {
    chainId: 2n,
    safe: randomAddress(),
    token: randomAddress(),
    amount: oneETH,
    feeBeneficiary: randomAddress(),
    feeAmount: oneETH
  }
]

export const records = [
  {
    kind: RecordKind.PRE,
    recorder: randomAddress(),
    data: ethers.hexlify(ethers.randomBytes(32))
  },
  {
    kind: RecordKind.POST,
    recorder: randomAddress(),
    data: ethers.hexlify(ethers.randomBytes(32))
  }
]

const attestationDataType =
  'tuple(bytes32 domainSeparator, uint256 chainId, address entryPoint, address safe, uint256 timestamp, bytes32 safeTxHash, address liquidityProvider, bytes32 spendsRoot, bytes32 debitsRoot, bytes32 recordsRoot)'
const spendDataArrayType = 'tuple(address token, uint256 amount)[]'
const debitDataArrayType =
  'tuple(uint256 chainId, address safe, address token, uint256 amount, address feeBeneficiary, uint256 feeAmount)[]'

export const protocolGuaranteesAttestationDataTypes = [attestationDataType, spendDataArrayType, debitDataArrayType]

export const onlyAllowedDebitTokenUserGuaranteeDataTypes = [attestationDataType, debitDataArrayType]
