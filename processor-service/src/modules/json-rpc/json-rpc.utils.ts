import { Abi, decodeFunctionData, DecodeFunctionDataReturnType, Hex } from 'viem'
import { z } from 'zod'

import { zc } from '../../libs/validation/zod.custom'
import { ZodValidationError } from '../../libs/validation/zod.error'

export const decode = <const ABIType extends Abi | readonly unknown[]>(
  abi: ABIType,
  data: Hex
): DecodeFunctionDataReturnType<ABIType> => {
  const result = decodeFunctionData({
    abi,
    data
  })
  return result
}

const EthCallParamsSchema = z
  .object({
    blockNumber: z.union([z.coerce.number(), z.enum(['latest'])]),
    to: zc.address(),
    data: zc.hex()
  })
  .required()

export const parseEthCall = (params: any[]): z.infer<typeof EthCallParamsSchema> => {
  const result = EthCallParamsSchema.safeParse({
    blockNumber: params[1],
    to: params[0].to,
    data: params[0].data
  })

  if (!result.success) {
    throw new ZodValidationError(result.error)
  }
  return result.data
}
