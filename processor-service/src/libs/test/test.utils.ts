import { ConfigModuleOptions } from '@nestjs/config'
import { TypeOrmModuleOptions } from '@nestjs/typeorm'
import '../utils'
import { Address, Hex } from 'viem'
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts'
import { JSONRPCRequest } from 'src/modules/json-rpc/dto/json-rpc.request.dto'
import { JSONRPCResponse } from 'src/modules/json-rpc/dto/json-rpc.response.dto'
import nock from 'nock'
import { HttpStatus } from '@nestjs/common'
import { load } from '../config/config.loader'

export const CHAIN_ID_SEPOLIA = 11155111
export const CHAIN_ID_BASE_SEPOLIA = 84532
export const CHAIN_ID_CHIADO = 10200

export const TEST_DB_CONFIG: TypeOrmModuleOptions = {
  type: 'sqlite',
  database: ':memory:',
  autoLoadEntities: true,
  entities: ['src/**/*.entity{.ts,.js}'],
  migrationsRun: true,
  migrations: ['src/libs/db/migrations/*{.ts,.js}'],
  dropSchema: true,
  logging: false
}

export const TEST_CONFIG: ConfigModuleOptions = {
  isGlobal: true,
  load: [load('.env.test.yaml')]
}

export const generateAccount = <T extends Hex | Address = Address>(
  toLowerCase = false
): { address: T; privateKey: string } => {
  const privateKey = generatePrivateKey()
  const { address } = privateKeyToAccount(privateKey)
  return {
    address: (toLowerCase ? address.toLowerCase() : address) as T,
    privateKey
  }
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
