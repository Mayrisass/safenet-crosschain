import { ValueTransformer } from 'typeorm'

export const bigintTransformer: ValueTransformer = {
  to: (val: bigint) => val.toString(),
  from: (val: string): bigint => BigInt(val)
}
