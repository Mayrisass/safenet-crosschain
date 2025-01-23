import { AddressLike } from 'ethers'

// Ethers output types contain two types: an object and an array
// This type converts the struct output type to an array
// We need this since contract methods that return structs return an array of the struct
type EthersStructOutputToArray<T> = T extends (infer U)[]
  ? EthersStructOutputToArray<U>[] // Handle arrays at this level
  : T extends object // If it's an object, recurse into its properties
    ? { [K in keyof T]: EthersStructOutputToArray<T[K]> }
    : T

// Resolves all addresses in the attestation - allowing it to be used with `ethers` APIs that only allow `string`
// address values.
type EthersResolveStruct<T> = {
  [K in keyof T]: T[K] extends (infer U)[]
    ? EthersResolveStruct<U>[] // Handle arrays at this level
    : T[K] extends object // If it's an object, recurse into its properties
      ? EthersResolveStruct<T[K]>
      : T[K] extends AddressLike // If it's an address, resolve it
        ? string
        : T[K]
}

export type { EthersResolveStruct, EthersStructOutputToArray }
