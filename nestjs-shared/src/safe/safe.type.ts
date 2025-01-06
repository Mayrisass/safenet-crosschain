import { Address } from 'viem'

export type Safe = Readonly<{
  chainId: number
  address: Address
  owners: Address[]
  nonce: number
  threshold: number
  version: string
  guard: Address
  fallbackHandler: Address
  modules: Address[]
  singleton: Address
}>
