import { encodeAbiParameters, encodePacked, keccak256 } from 'viem'

import type { Debit, Settlement } from './safenet.type'

const DEBIT_TYPEHASH = '0xa3dce4ff531584d5f74f2cdf9c1f5ec8f18c36e3d998666969b8861a11ee8a39'
/**
 * Hashes a `Debit` struct.
 * @param debit 'Debit' struct
 * @returns the 32 bytes long hash
 */
export const hashDebit = (debit: Debit) => {
  return keccak256(
    encodeAbiParameters(
      [
        {
          name: 'DEBIT_TYPEHASH',
          type: 'bytes32'
        },
        {
          name: 'chainId',
          type: 'uint256'
        },
        {
          name: 'safe',
          type: 'address'
        },
        {
          name: 'token',
          type: 'address'
        },
        {
          name: 'amount',
          type: 'uint256'
        },
        {
          name: 'feeBeneficiary',
          type: 'address'
        },
        {
          name: 'feeAmount',
          type: 'uint256'
        }
      ],
      [
        DEBIT_TYPEHASH,
        BigInt(debit.chainId),
        debit.safe,
        debit.token,
        debit.amount,
        debit.feeBeneficiary,
        debit.feeAmount
      ]
    )
  )
}

/**
 * Hashes a 'Settlement' struct. Can be used to e.g. pre-compute the 'settlementHash'
 * @param chainId network of the settlement
 * @param settlementEngineAddress contract address of the settlementEngine
 * @param settlement the Settlement struct data
 * @returns the 32 bytes long hash
 */
export const hashSettlement = ({
  chainId,
  settlementEngineAddress,
  settlement
}: {
  chainId: number
  settlementEngineAddress: string
  settlement: Settlement
}) => {
  const SETTLEMENT_TYPEHASH = '0x9fd00f11eae5346c92e48f5fc80fbd99d8656d07a84d481f1a9f28cca795aafb'
  const DOMAIN_SEPARATOR_TYPEHASH = '0x47e79534a245952e8b16893a336b85a3d9ea9fa8c573f3d803afb92a79469218'
  const debitRootHash = hashDebit(settlement.debit)

  const domainSeparator = keccak256(
    encodeAbiParameters(
      [
        {
          name: 'DOMAIN_SEPARATOR_TYPEHASH',
          type: 'bytes32'
        },
        {
          name: 'chainId',
          type: 'uint256'
        },
        {
          name: 'verifyingContract',
          type: 'address'
        }
      ],
      [DOMAIN_SEPARATOR_TYPEHASH, BigInt(chainId), settlementEngineAddress]
    )
  )

  const settlementHash = keccak256(
    encodeAbiParameters(
      [
        {
          name: 'SETTLEMENT_TYPEHASH',
          type: 'bytes32'
        },
        {
          name: 'attestationHash',
          type: 'bytes32'
        },
        {
          name: 'attestationTimestamp',
          type: 'uint256'
        },
        {
          name: 'debitIndex',
          type: 'uint256'
        },
        {
          name: 'debitRootHash',
          type: 'bytes32'
        },
        {
          name: 'liquidityProvider',
          type: 'address'
        }
      ],
      [
        SETTLEMENT_TYPEHASH,
        settlement.attestationHash,
        settlement.attestationTimestamp,
        settlement.debitIndex,
        debitRootHash,
        settlement.liquidityProvider
      ]
    )
  )

  return keccak256(encodePacked(['bytes2', 'bytes32', 'bytes32'], ['0x1901', domainSeparator, settlementHash]))
}
