import { HttpStatus } from '@nestjs/common'
import { randomBytes } from 'crypto'
import nock from 'nock'
import { JSONRPCRequest } from 'src/modules/json-rpc/dto/json-rpc.request.dto'
import { JSONRPCResponse } from 'src/modules/json-rpc/dto/json-rpc.response.dto'
import { Address, Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'

import '../utils'

export const CHAIN_ID_SEPOLIA = 11155111
export const CHAIN_ID_BASE_SEPOLIA = 84532
export const CHAIN_ID_CHIADO = 10200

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
