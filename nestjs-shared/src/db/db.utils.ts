import { ValueTransformer } from 'typeorm'

export const bigintTransformer: ValueTransformer = {
  to: (val?: bigint | null) => (typeof val === 'bigint' ? val.toString() : null),
  from: (val?: string | null) => (typeof val === 'string' ? BigInt(val) : null)
}
