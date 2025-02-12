import { HttpStatus } from '@nestjs/common'
import { ConfigModule } from '@nestjs/config'
import { Test, TestingModule } from '@nestjs/testing'
import nock from 'nock'
import { checksumAddress, Hex, padHex } from 'viem'
import { z } from 'zod'

import { load } from '../config/config.loader'
import { CHAINS } from '../constants'
import { randomHex } from '../test/test.utils'
import { SafeNotDeployedError, TransactionNotFoundError } from './safe.error'
import { SafeTransactionService } from './safe.transaction.service'

const CHAIN_ID = CHAINS.BASE_SEPOLIA
const SAFE_ADDR = '0x407dfFacD9b582cd3867695f16F32615dD82A9F5'
const SAFE_TX_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const UNKNOWN_SAFE_TX_HASH = padHex('0x01')

const SAFE_INFO_RESPONSE = {
  address: SAFE_ADDR,
  nonce: '5',
  threshold: 1,
  owners: ['0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'],
  masterCopy: '0x3E5c63644E683549055b9Be8653de26E0B4CD36E',
  modules: [],
  fallbackHandler: '0xf48f2B2d2a534e402487b3ee7C18c33Aec0Fe5e4',
  guard: '0x0000000000000000000000000000000000000000',
  version: '1.3.0+L2'
}

const SAFE_CREATION_RESPONSE = {
  created: '2025-02-05T11:05:24Z',
  creator: '0xB5E64e857bb7b5350196C5BAc8d639ceC1072745',
  transactionHash: '0x32f7f3d251628e597647afee18f5424dcd6738c90de455071acaecc0ed873c8f',
  factoryAddress: '0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67',
  masterCopy: '0x41675C099F32341bf84BFc5382aF534df5C7461a',
  setupData:
    '0xb63e800d00000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000001000000000000000000000000bd89a1ce4dde368ffab0ec35506eece0b1ffdc540000000000000000000000000000000000000000000000000000000000000140000000000000000000000000fd0732dc9e303f09fcef3a7388ad10a83459ec99000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000005afe7a11e70000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000001000000000000000000000000b5e64e857bb7b5350196c5bac8d639cec10727450000000000000000000000000000000000000000000000000000000000000024fe51f64300000000000000000000000029fcb43b46531bca003ddc8fcb67ffe91900c76200000000000000000000000000000000000000000000000000000000',
  saltNonce: '7',
  dataDecoded: {
    method: 'setup',
    parameters: [
      {
        name: '_owners',
        type: 'address[]',
        value: ['0xB5E64e857bb7b5350196C5BAc8d639ceC1072745']
      },
      {
        name: '_threshold',
        type: 'uint256',
        value: '1'
      },
      {
        name: 'to',
        type: 'address',
        value: '0xBD89A1CE4DDe368FFAB0eC35506eEcE0b1fFdc54'
      },
      {
        name: 'data',
        type: 'bytes',
        value: '0xfe51f64300000000000000000000000029fcb43b46531bca003ddc8fcb67ffe91900c762'
      },
      {
        name: 'fallbackHandler',
        type: 'address',
        value: '0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99'
      },
      {
        name: 'paymentToken',
        type: 'address',
        value: '0x0000000000000000000000000000000000000000'
      },
      {
        name: 'payment',
        type: 'uint256',
        value: '0'
      },
      {
        name: 'paymentReceiver',
        type: 'address',
        value: '0x5afe7A11E7000000000000000000000000000000'
      }
    ]
  },
  userOperation: null
}

const PENDING_MULTISIG_TXS_RESPONSE = {
  count: 1,
  next: null,
  previous: null,
  results: [
    {
      safe: SAFE_ADDR,
      to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
      value: '0',
      data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
      operation: 0,
      gasToken: '0x0000000000000000000000000000000000000000',
      safeTxGas: 0,
      baseGas: 0,
      gasPrice: '0',
      refundReceiver: '0x0000000000000000000000000000000000000000',
      nonce: 5,
      executionDate: null,
      submissionDate: '2024-09-24T13:56:30.241579Z',
      modified: '2024-09-24T13:56:30.287748Z',
      blockNumber: null,
      transactionHash: null,
      safeTxHash: SAFE_TX_HASH,
      proposer: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
      executor: null,
      isExecuted: false,
      isSuccessful: null,
      ethGasPrice: null,
      maxFeePerGas: null,
      maxPriorityFeePerGas: null,
      gasUsed: null,
      fee: null,
      origin: 'safenet',
      dataDecoded: {
        method: 'transfer',
        parameters: [
          {
            name: 'to',
            type: 'address',
            value: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb'
          },
          {
            name: 'value',
            type: 'uint256',
            value: '10000'
          }
        ]
      },
      confirmationsRequired: 1,
      confirmations: [
        {
          owner: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
          submissionDate: '2024-09-24T13:56:30.287748Z',
          transactionHash: null,
          signature:
            '0x45974d6041b53f61a2e28b8489ce3399b74c7cfffd818280d62e82047dd4834a0acdcd6e1ff27d7423ec3547bd2d43a1d1db853978dbe27c3abfd6d74295d6c820',
          signatureType: 'ETH_SIGN'
        }
      ],
      trusted: true,
      signatures: null
    }
  ],
  countUniqueNonce: 6
}

const testConfigSchemaWithTransactionService = z.object({
  txs_services: z.record(z.coerce.number(), z.string().url())
})

describe('SafeTransactionService', () => {
  let safeTransactionService: SafeTransactionService

  beforeEach(async () => {
    const app: TestingModule = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          load: [load(`${__dirname}/../test/config.test.yaml`, testConfigSchemaWithTransactionService)]
        })
      ],
      controllers: [],
      providers: [SafeTransactionService]
    }).compile()

    safeTransactionService = app.get<SafeTransactionService>(SafeTransactionService)
  })

  beforeEach(() => {
    nock('https://safe-transaction-base-sepolia.safe.global/')
      .get(`/api/v1/safes/${SAFE_ADDR}/`)
      .reply(HttpStatus.OK, SAFE_INFO_RESPONSE)
  })

  describe('loadSafe', () => {
    it('should load a Safe', async () => {
      const safe = await safeTransactionService.loadSafe({ chainId: CHAIN_ID, safeAddress: SAFE_ADDR })
      expect(safe).toMatchObject({
        chainId: CHAIN_ID,
        address: SAFE_ADDR,
        owners: SAFE_INFO_RESPONSE.owners,
        threshold: SAFE_INFO_RESPONSE.threshold,
        nonce: Number(SAFE_INFO_RESPONSE.nonce),
        version: SAFE_INFO_RESPONSE.version,
        guard: SAFE_INFO_RESPONSE.guard,
        modules: SAFE_INFO_RESPONSE.modules,
        fallbackHandler: SAFE_INFO_RESPONSE.fallbackHandler,
        singleton: SAFE_INFO_RESPONSE.masterCopy
      })
    })

    it('should return a SafeNotDeployedError', async () => {
      const nonExistingSafe = '0x0000000000000000000000000000000000000002'

      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/safes/${nonExistingSafe}/`)
        .reply(HttpStatus.NOT_FOUND)

      await expect(
        safeTransactionService.loadSafe({
          chainId: CHAIN_ID,
          safeAddress: nonExistingSafe
        })
      ).rejects.toThrow(SafeNotDeployedError)
    })
  })

  describe('getPendingMultisigTransactions', () => {
    beforeEach(() => {
      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/safes/${SAFE_ADDR}/multisig-transactions/`)
        .query({
          has_confirmations: true,
          ordering: 'nonce',
          executed: false,
          nonce__gte: SAFE_INFO_RESPONSE.nonce
        })
        .reply(HttpStatus.OK, PENDING_MULTISIG_TXS_RESPONSE)
    })

    it('should load Safe Multisig pending transactions', async () => {
      const txs = await safeTransactionService.getPendingMultisigTransactions({
        chainId: CHAIN_ID,
        safeAddress: SAFE_ADDR
      })
      expect(txs.count).toEqual(1)
      expect(txs.results.length).toEqual(1)
      expect(txs.results).toEqual(
        expect.arrayContaining([
          {
            safe: SAFE_ADDR,
            to: '0x036CbD53842c5426634e7929541eC2318f3dCF7e',
            value: '0',
            data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
            operation: 0,
            gasToken: '0x0000000000000000000000000000000000000000',
            safeTxGas: 0,
            baseGas: 0,
            gasPrice: '0',
            refundReceiver: '0x0000000000000000000000000000000000000000',
            nonce: 5,
            executionDate: null,
            submissionDate: '2024-09-24T13:56:30.241579Z',
            modified: '2024-09-24T13:56:30.287748Z',
            blockNumber: null,
            transactionHash: null,
            safeTxHash: '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937',
            proposer: '0x08Af3DCb58e47Ec8DB189cBc564F15cD9e1E9cAb',
            executor: null,
            isExecuted: false,
            isSuccessful: null,
            ethGasPrice: null,
            maxFeePerGas: null,
            maxPriorityFeePerGas: null,
            gasUsed: null,
            fee: null,
            origin: 'safenet',
            dataDecoded: expect.anything(),
            confirmationsRequired: 1,
            confirmations: expect.anything(),
            trusted: true,
            signatures: null
          }
        ])
      )
    })
  })

  describe('getMultisigTransaction', () => {
    beforeEach(() => {
      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/multisig-transactions/${SAFE_TX_HASH}/`)
        .reply(HttpStatus.OK, PENDING_MULTISIG_TXS_RESPONSE.results[0])

      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/multisig-transactions/${UNKNOWN_SAFE_TX_HASH}/`)
        .reply(HttpStatus.NOT_FOUND)
    })
    it('should load a Safe Multisig transaction', async () => {
      const tx = await safeTransactionService.getMultisigTransaction(CHAIN_ID, SAFE_TX_HASH)
      expect(tx).toEqual(PENDING_MULTISIG_TXS_RESPONSE.results[0])
    })

    it('should return custom error if tx is not found', async () => {
      await expect(
        safeTransactionService.getMultisigTransaction(CHAIN_ID, UNKNOWN_SAFE_TX_HASH as Hex)
      ).rejects.toThrow(TransactionNotFoundError)
    })
  })

  describe('getSafeCreation', () => {
    it('should load a Safe creation', async () => {
      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/safes/${SAFE_ADDR}/creation/`)
        .reply(HttpStatus.OK, SAFE_CREATION_RESPONSE)

      const safeCreation = await safeTransactionService.getSafeCreation(CHAIN_ID, SAFE_ADDR)
      expect(safeCreation).toEqual(SAFE_CREATION_RESPONSE)
    })
  })

  describe('getKnownContracts', () => {
    it('should query the known contracts endpoint', async () => {
      const address = checksumAddress(randomHex({ size: 20 }))

      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/contracts/${address}/`)
        .reply(HttpStatus.OK, {
          address: address,
          name: 'MultiSend',
          displayName: 'Safe: MultiSend 1.3.0',
          logoUri: 'https://logo.net/img.png',
          contractAbi: null,
          trustedForDelegateCall: true
        })

      const knownContract = await safeTransactionService.getKnownContracts(CHAIN_ID, address)
      expect(knownContract?.address).toEqual(address)
      expect(knownContract?.trustedForDelegateCall).toEqual(true)
    })

    it('should throw a TransactionServiceError expection', async () => {
      const address = checksumAddress(randomHex({ size: 20 }))

      nock('https://safe-transaction-base-sepolia.safe.global/')
        .get(`/api/v1/contracts/${address}/`)
        .reply(HttpStatus.NOT_FOUND, {
          detail: 'No Contract matches the given query.'
        })

      expect(await safeTransactionService.getKnownContracts(CHAIN_ID, address)).not.toBeDefined()
    })
  })
})
