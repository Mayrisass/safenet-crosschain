import { encodeAbiParameters, encodePacked, keccak256, parseAbiParameters } from 'viem'

import type { Debit, Settlement, Spend, Record } from './safenet.type'

////////////////////////////////////////////////////////////
// RECORD
////////////////////////////////////////////////////////////

const RECORD_TYPEHASH = '0x8aa7bc3afd6907e634ed89e49503d911fd4380bd994daf1b9f55e94e1e6d18ee'

/**
 * Hashes a `Record` struct.
 * @param record 'Record' struct
 * @returns the 32 bytes long hash
 */
export const hashRecord = (record: Record) => {
  return keccak256(
    encodeAbiParameters(parseAbiParameters('bytes32 typeHash, uint8 kind, address recorder, bytes32 data'), [
      RECORD_TYPEHASH,
      record.kind,
      record.recorder,
      keccak256(record.data)
    ])
  )
}

/**
 * Hashes an array of `Record` structs.
 * @param records array of `Record` structs
 * @returns the 32 bytes long hash
 */
export const hashRecords = (records: Record[]) => {
  return keccak256(encodePacked(['bytes32[]'], [records.map(hashRecord)]))
}

////////////////////////////////////////////////////////////
// SPEND
////////////////////////////////////////////////////////////

const SPEND_TYPEHASH = '0x0ccbf941e10c27b17bec6be978cc34ae661be829854567f12977f4c35519bcb8'

/**
 * Hashes a `Spend` struct.
 * @param spend 'Spend' struct
 * @returns the 32 bytes long hash
 */
export const hashSpend = (spend: Spend) => {
  return keccak256(
    encodeAbiParameters(parseAbiParameters(['bytes32 typeHash, address token, uint256 amount']), [
      SPEND_TYPEHASH,
      spend.token,
      spend.amount
    ])
  )
}

/**
 * Hashes an array of `Spend` structs.
 * @param spends array of `Spend` structs
 * @returns the 32 bytes long hash
 */
export const hashSpends = (spends: Spend[]) => {
  return keccak256(encodePacked(['bytes32[]'], [spends.map(hashSpend)]))
}

////////////////////////////////////////////////////////////
// DEBIT
////////////////////////////////////////////////////////////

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
 * Hashes an array of `Debit` structs.
 * @param debits array of `Debit` structs
 * @returns the 32 bytes long hash
 */
export const hashDebits = (debits: Debit[]) => {
  return keccak256(encodePacked(['bytes32[]'], [debits.map(hashDebit)]))
}

////////////////////////////////////////////////////////////
// SETTLEMENT
////////////////////////////////////////////////////////////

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
