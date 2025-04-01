import { BigNumberish, AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { SafenetSettlementEngine, Settlement, Attestation } from '../../typechain-types/src/SafenetSettlementEngine'
import { EthersResolveStruct, EthersStructOutputToArray } from './types'

const SETTLEMENT_EIP712_TYPE = {
  Settlement: [
    { name: 'attestationHash', type: 'bytes32' },
    { name: 'attestationTimestamp', type: 'uint256' },
    { name: 'debitIndex', type: 'uint256' },
    { name: 'debit', type: 'Debit' },
    { name: 'liquidityProvider', type: 'address' }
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

const enum SettlementState {
  UNINITIALIZED = 0,
  INITIALIZED = 1,
  CHALLENGED = 2,
  INVALID = 3,
  PROVEN = 4,
  EXECUTED = 5
}

async function resolveSettlement(settlement: Settlement.V1Struct): Promise<EthersResolveStruct<Settlement.V1Struct>> {
  return {
    ...settlement,
    liquidityProvider: await ethers.resolveAddress(settlement.liquidityProvider),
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
  settlement: Settlement.V1Struct
): Promise<string> {
  // Explicitly define the domain with only the fields used in the contract
  const domain = {
    chainId,
    verifyingContract: await ethers.resolveAddress(verifyingContract)
  }

  const resolvedSettlement = await resolveSettlement(settlement)
  return ethers.TypedDataEncoder.hash(domain, SETTLEMENT_EIP712_TYPE, resolvedSettlement)
}

function hashDebit(debit: Attestation.DebitStruct): string {
  return ethers.TypedDataEncoder.hashStruct('Debit', { Debit: SETTLEMENT_EIP712_TYPE.Debit }, debit)
}

function hashDebits(debits: Attestation.DebitStruct[]): string {
  return ethers.solidityPackedKeccak256(['bytes32[]'], [debits.map((debit) => hashDebit(debit))])
}

type SettlementTuple = EthersStructOutputToArray<Settlement.V1StructOutput>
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
    ],
    await ethers.resolveAddress(settlement.liquidityProvider)
  ]
}

// When calling methods that return a struct, the return type is a tuple.
// This function converts the struct to a tuple.
type SettlementEngineTuple = EthersStructOutputToArray<SafenetSettlementEngine.SettlementEngineParamsStructOutput>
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

type SettlementStateTuple = EthersStructOutputToArray<SafenetSettlementEngine.SettlementStateStructOutput>
async function getSettlementStateAsStructOutput(
  settlementState: SafenetSettlementEngine.SettlementStateStruct
): Promise<SettlementStateTuple> {
  return [
    BigInt(settlementState.finalizedAt),
    await ethers.resolveAddress(settlementState.initiator),
    await ethers.resolveAddress(settlementState.challenger),
    BigInt(settlementState.status)
  ]
}

function getSettlementStructFromContractOutput(settlementArray: Settlement.V1StructOutput): Settlement.V1Struct {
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
    },
    liquidityProvider: settlementArray[4]
  }
}

export {
  SETTLEMENT_EIP712_TYPE,
  SettlementState,
  hashDebit,
  hashDebits,
  hashSettlement,
  getSettlementAsStructOutput,
  getSettlementEngineParamsAsStructOutput,
  getSettlementStateAsStructOutput,
  getSettlementStructFromContractOutput
}
