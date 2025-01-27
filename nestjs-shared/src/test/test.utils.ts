import { HttpStatus } from '@nestjs/common'
import { randomBytes } from 'crypto'
import nock from 'nock'
import { Address, Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

import { JSONRPCRequest, JSONRPCResponse } from '../validation/zod.schemas'

export const generateAccount = <T extends Hex | Address = Address>(
  toLowerCase = false
): { address: T; privateKey: Hex } => {
  const privateKey = generatePrivateKey()
  const { address } = privateKeyToAccount(privateKey)
  return {
    address: (toLowerCase ? address.toLowerCase() : address) as T,
    privateKey
  }
}

/**
 * Generates a random hex string prefixed with '0x'
 * @param size in bytes
 */
export const randomHex = ({ size = 32 }: { size?: number } = {}): Hex => {
  return `0x${randomBytes(size).toString('hex')}` as Hex
}

export const randomBigInt = (max = 1000000000): bigint => {
  return BigInt(Math.floor(Math.random() * max))
}

export type JSONRPCSample = { request: JSONRPCRequest; response: JSONRPCResponse }

export const mockRPCCall = (
  endpoint: string,
  req: JSONRPCRequest,
  resp: JSONRPCResponse,
  status = HttpStatus.OK
): void => {
  nock(endpoint)
    .post('/', { ...req, id: /.+/i })
    .reply(status, resp)
}
