import { BigNumberish, BytesLike, AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetSettlementEngine, Settlement } from '../../typechain-types/src/SafenetSettlementEngine'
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

const enum SettlementState {
  INITIALIZED = 0,
  CHALLENGED = 1,
  INVALID = 2,
  PROVEN = 3,
  EXECUTED = 4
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

async function hashSettlement(
  chainId: BigNumberish,
  verifyingContract: AddressLike,
  settlement: Settlement
): Promise<string> {
  // Explicitly define the domain with only the fields used in the contract
  const domain = {
    chainId,
    verifyingContract: await ethers.resolveAddress(verifyingContract)
  }

  const resolvedSettlement = await resolveSettlement(settlement)
  return ethers.TypedDataEncoder.hash(domain, SETTLEMENT_EIP712_TYPE, resolvedSettlement)
}

function hashDebit(debit: Debit): string {
  return ethers.TypedDataEncoder.hashStruct('Debit', { Debit: SETTLEMENT_EIP712_TYPE.Debit }, debit)
}

type StructOutputToArray<T> = T extends (infer U)[]
  ? StructOutputToArray<U>[] // Handle arrays at this level
  : T extends object // If it's an object, recurse into its properties
    ? { [K in keyof T]: StructOutputToArray<T[K]> }
    : T

type SettlementTuple = StructOutputToArray<Settlement.V1StructOutput>
async function getSettlementAsStructOutput(settlement: Settlement.V1Struct): Promise<SettlementTuple> {
  return [
    ethers.hexlify(settlement.attestationHash),
    BigInt(settlement.attestationTimestamp),
    BigInt(settlement.debitIndex),
    [
      BigInt(settlement.debit.chainId),
      await ethers.resolveAddress(settlement.debit.safe),
      await ethers.resolveAddress(settlement.debit.token),
      BigInt(settlement.debit.amount),
      await ethers.resolveAddress(settlement.debit.feeBeneficiary),
      BigInt(settlement.debit.feeAmount)
    ]
  ]
}

// When calling methods that return a struct, the return type is a tuple.
// This function converts the struct to a tuple.
type SettlementEngineTuple = StructOutputToArray<SafenetSettlementEngine.SettlementEngineParamsStructOutput>
function getSettlementEngineParamsAsStructOutput(
  settlementEngineParams: SafenetSettlementEngine.SettlementEngineParamsStruct
): SettlementEngineTuple {
  return [
    BigInt(settlementEngineParams.collateral),
    BigInt(settlementEngineParams.initPeriod),
    BigInt(settlementEngineParams.challengePeriod),
    BigInt(settlementEngineParams.proofPeriod),
    BigInt(settlementEngineParams.executionPeriod)
  ]
}

type SettlementStateTuple = StructOutputToArray<SafenetSettlementEngine.SettlementStateStructOutput>
async function getSettlementStateAsStructOutput(
  settlementState: SafenetSettlementEngine.SettlementStateStruct
): Promise<SettlementStateTuple> {
  return [
    BigInt(settlementState.finalizedAt),
    await ethers.resolveAddress(settlementState.challenger),
    BigInt(settlementState.status)
  ]
}

function getSettlementStructFromContractOutput(settlementArray: Settlement.V1StructOutput): Settlement {
  return {
    attestationHash: settlementArray[0],
    attestationTimestamp: settlementArray[1],
    debitIndex: settlementArray[2],
    debit: {
      chainId: settlementArray[3][0],
      safe: settlementArray[3][1],
      token: settlementArray[3][2],
      amount: settlementArray[3][3],
      feeBeneficiary: settlementArray[3][4],
      feeAmount: settlementArray[3][5]
    }
  }
}

export type { Settlement }
export {
  SETTLEMENT_EIP712_TYPE,
  SettlementState,
  hashDebit,
  hashSettlement,
  getSettlementAsStructOutput,
  getSettlementEngineParamsAsStructOutput,
  getSettlementStateAsStructOutput,
  getSettlementStructFromContractOutput
}
