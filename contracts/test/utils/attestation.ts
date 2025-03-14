import type { BigNumberish, AddressLike } from 'ethers'
import { ethers } from 'hardhat'

import { Attestation } from '../../typechain-types/src/SafenetEntryPoint'
import { EthersResolveStruct } from './types'

export const ATTESTATION_EIP712_TYPES = {
  Attestation: [
    { name: 'chainId', type: 'uint256' },
    { name: 'entryPoint', type: 'address' },
    { name: 'safe', type: 'address' },
    { name: 'timestamp', type: 'uint256' },
    { name: 'safeTxHash', type: 'bytes32' },
    { name: 'liquidityProvider', type: 'address' },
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

export enum RecordKind {
  DATA = 0,
  PRE = 1,
  POST = 2
}

export type Options = {
  homeChainId: BigNumberish
  attestationHandler: AddressLike
}

export async function resolveAttestation(
  attestation: Attestation.V1Struct
): Promise<EthersResolveStruct<Attestation.V1Struct>> {
  return {
    ...attestation,
    entryPoint: await ethers.resolveAddress(attestation.entryPoint),
    liquidityProvider: await ethers.resolveAddress(attestation.liquidityProvider),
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

export async function resolveSpend(
  spend: Attestation.SpendStruct
): Promise<EthersResolveStruct<Attestation.SpendStruct>> {
  return {
    ...spend,
    token: await ethers.resolveAddress(spend.token)
  }
}

export function hashSpend(spend: Attestation.SpendStruct): string {
  return ethers.TypedDataEncoder.hashStruct('Spend', { Spend: ATTESTATION_EIP712_TYPES.Spend }, spend)
}

export function hashSpends(spends: Attestation.SpendStruct[]): string {
  return ethers.solidityPackedKeccak256(['bytes32[]'], [spends.map((spend) => hashSpend(spend))])
}

export function hashRecord(record: Attestation.RecordStruct): string {
  return ethers.TypedDataEncoder.hashStruct('Record', { Record: ATTESTATION_EIP712_TYPES.Record }, record)
}

export function hashRecords(records: Attestation.RecordStruct[]): string {
  return ethers.solidityPackedKeccak256(['bytes32[]'], [records.map((record) => hashRecord(record))])
}

export async function resolveDebit(
  debit: Attestation.DebitStruct
): Promise<EthersResolveStruct<Attestation.DebitStruct>> {
  return {
    ...debit,
    safe: await ethers.resolveAddress(debit.safe),
    token: await ethers.resolveAddress(debit.token),
    feeBeneficiary: await ethers.resolveAddress(debit.feeBeneficiary)
  }
}

export async function resolveRecord(
  record: Attestation.RecordStruct
): Promise<EthersResolveStruct<Attestation.RecordStruct>> {
  return {
    ...record,
    recorder: await ethers.resolveAddress(record.recorder)
  }
}

export async function hashAttestation(
  { homeChainId, attestationHandler }: Options,
  attestation: Attestation.V1Struct
): Promise<string> {
  const domain = {
    chainId: homeChainId,
    verifyingContract: await ethers.resolveAddress(attestationHandler)
  }
  attestation = await resolveAttestation(attestation)
  return ethers.TypedDataEncoder.hash(domain, ATTESTATION_EIP712_TYPES, attestation)
}

export async function attestationToArgs(attestation: Attestation.V1Struct) {
  const resolvedAttestation = await resolveAttestation(attestation)
  return [
    resolvedAttestation.chainId,
    resolvedAttestation.entryPoint,
    resolvedAttestation.safe,
    resolvedAttestation.timestamp,
    resolvedAttestation.safeTxHash,
    resolvedAttestation.liquidityProvider,
    resolvedAttestation.spends.map((spend) => [spend.token, spend.amount] as const),
    resolvedAttestation.debits.map(
      (debit) => [debit.chainId, debit.safe, debit.token, debit.amount, debit.feeBeneficiary, debit.feeAmount] as const
    ),
    resolvedAttestation.records.map((record) => [record.kind, record.recorder, record.data] as const)
  ] as const
}
