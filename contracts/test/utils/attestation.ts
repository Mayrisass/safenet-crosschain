import type { BigNumberish, BytesLike, AddressLike } from 'ethers'
import { ethers } from 'hardhat'

export const ATTESTATION_EIP712_TYPES = {
  Attestation: [
    { name: 'entryPoint', type: 'address' },
    { name: 'safe', type: 'address' },
    { name: 'timestamp', type: 'uint256' },
    { name: 'safeTxHash', type: 'bytes32' },
    { name: 'spends', type: 'Spend[]' },
    { name: 'debits', type: 'Debit[]' },
    { name: 'records', type: 'Record[]' }
  ],
  Spend: [
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' }
  ],
  Debit: [
    { name: 'chainId', type: 'uint256' },
    { name: 'safe', type: 'address' },
    { name: 'token', type: 'address' },
    { name: 'amount', type: 'uint256' },
    { name: 'feeBeneficiary', type: 'address' },
    { name: 'feeAmount', type: 'uint256' }
  ],
  Record: [
    { name: 'kind', type: 'uint8' },
    { name: 'recorder', type: 'address' },
    { name: 'data', type: 'bytes' }
  ]
}

export type Spend = {
  token: AddressLike
  amount: BigNumberish
}

export type Debit = {
  chainId: BigNumberish
  safe: AddressLike
  token: AddressLike
  amount: BigNumberish
  feeBeneficiary: AddressLike
  feeAmount: BigNumberish
}

export enum RecordKind {
  DATA = 0,
  PRE = 1,
  POST = 2
}

export type Record = {
  kind: RecordKind
  recorder: AddressLike
  data: BytesLike
}

export type Options = {
  homeChainId: BigNumberish
  attestationHandler: AddressLike
}

export type Attestation = {
  entryPoint: AddressLike
  safe: AddressLike
  timestamp: number
  safeTxHash: BytesLike
  spends: Spend[]
  debits: Debit[]
  records: Record[]
}

// Resolves all addresses in the attestation - allowing it to be used with `ethers` APIs that only allow `string`
// address values.
export async function resolveAttestation(attestation: Attestation) {
  return {
    ...attestation,
    entryPoint: await ethers.resolveAddress(attestation.entryPoint),
    safe: await ethers.resolveAddress(attestation.safe),
    spends: await Promise.all(
      attestation.spends.map(async (spend) => ({
        ...(await resolveSpend(spend))
      }))
    ),
    debits: await Promise.all(
      attestation.debits.map(async (debit) => ({
        ...(await resolveDebit(debit))
      }))
    ),
    records: await Promise.all(
      attestation.records.map(async (record) => ({
        ...(await resolveRecord(record))
      }))
    )
  }
}

export async function resolveSpend(spend: Spend) {
  return {
    ...spend,
    token: await ethers.resolveAddress(spend.token)
  }
}

export async function resolveDebit(debit: Debit) {
  return {
    ...debit,
    safe: await ethers.resolveAddress(debit.safe),
    token: await ethers.resolveAddress(debit.token),
    feeBeneficiary: await ethers.resolveAddress(debit.feeBeneficiary)
  }
}

export async function resolveRecord(record: Record) {
  return {
    ...record,
    recorder: await ethers.resolveAddress(record.recorder)
  }
}

export async function hashAttestation({ homeChainId, attestationHandler }: Options, attestation: Attestation) {
  const domain = {
    chainId: homeChainId,
    verifyingContract: await ethers.resolveAddress(attestationHandler)
  }
  attestation = await resolveAttestation(attestation)
  return ethers.TypedDataEncoder.hash(domain, ATTESTATION_EIP712_TYPES, attestation)
}

export async function attestationToArgs(attestation: Attestation) {
  attestation = await resolveAttestation(attestation)
  return [
    attestation.entryPoint,
    attestation.safe,
    attestation.timestamp,
    attestation.safeTxHash,
    attestation.spends.map((spend) => [spend.token, spend.amount] as const),
    attestation.debits.map(
      (debit) => [debit.chainId, debit.safe, debit.token, debit.amount, debit.feeBeneficiary, debit.feeAmount] as const
    ),
    attestation.records.map((record) => [record.kind, record.recorder, record.data] as const)
  ] as const
}
