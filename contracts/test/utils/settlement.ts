import { BigNumberish, BytesLike, AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { Settlement } from '../../typechain-types'
import { Debit } from './attestation'

const SETTLEMENT_EIP712_TYPE = {
  Settlement: [
    { name: 'attestationHash', type: 'bytes32' },
    { name: 'attestationTimestamp', type: 'uint256' },
    { name: 'debitIndex', type: 'uint256' },
    { name: 'debit', type: 'Debit' }
  ],
  Debit: [
    { name: 'chainId', type: 'uint256' },
    { name: 'safe', type: 'address' },
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
    { name: 'feeBeneficiary', type: 'address' },
    { name: 'feeAmount', type: 'uint256' }
  ]
}

type Settlement = {
  attestationHash: BytesLike
  attestationTimestamp: BigNumberish
  debitIndex: BigNumberish
  debit: Debit
}

async function resolveSettlement(settlement: Settlement) {
  return {
    ...settlement,
    debit: {
      ...settlement.debit,
      safe: await ethers.resolveAddress(settlement.debit.safe),
      token: await ethers.resolveAddress(settlement.debit.token),
      feeBeneficiary: await ethers.resolveAddress(settlement.debit.feeBeneficiary)
    }
  }
}

async function hashSettlement(chainId: BigNumberish, verifyingContract: AddressLike, settlement: Settlement) {
  // Explicitly define the domain with only the fields used in the contract
  const domain = {
    chainId,
    verifyingContract: await ethers.resolveAddress(verifyingContract)
  }

  const resolvedSettlement = await resolveSettlement(settlement)
  return ethers.TypedDataEncoder.hash(domain, SETTLEMENT_EIP712_TYPE, resolvedSettlement)
}

function getSettlementAsStructOutput(
  attestationHash: BytesLike,
  attestationTimestamp: BigNumberish,
  debitIndex: BigNumberish,
  debit: Debit
): Settlement.V1StructOutput {
  return [attestationHash, attestationTimestamp, debitIndex, Object.values(debit)]
}

export type { Settlement }
export { SETTLEMENT_EIP712_TYPE, hashSettlement, getSettlementAsStructOutput }
