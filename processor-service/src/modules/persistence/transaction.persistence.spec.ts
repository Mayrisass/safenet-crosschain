import { Test, TestingModule } from '@nestjs/testing'
import { TypeOrmModule } from '@nestjs/typeorm'
import { CHAINS, RecordKind } from '@safe-global/safenet-nestjs-shared'
import { Address, zeroAddress } from 'viem'

import { TestModules } from '../../libs/test/test.module'
import { ExecTransactionDTO } from '../transaction/dto/exectransaction.dto'
import { SafenetTransactionEntity } from './entity/safenet-transaction.entity'
import { TransactionNotFoundException } from './persistence.error'
import { TransactionPersistence } from './transaction.persistence'

const token = 'USDC'
const SAFE_ADDR = '0x3dC728a583679bEAf4F0AfC3886B52A19E2a10FE'
const SAFE_TX_HASH = '0x1c6c8699cbdc8e4bc15f5cec67d144efe5803f9f954a10477fad4c7d7ba63450'
const ATTESTATION_HASH = '0x23e138bf4f9980f4213c1cbf2719c352f6344d47acb61ad87b7335c4f6f1e937'
const FULLFILED_AT = new Date(1736161408000)
const PROCESSOR_ADDR: Address = '0xeee11ff99B4bc81736738115986510f73B3eDb0e'

const DTO: ExecTransactionDTO = {
  safe: SAFE_ADDR,
  chainId: CHAINS.BASE_SEPOLIA,
  liquidityProvider: PROCESSOR_ADDR,
  safeTx: {
    safe: SAFE_ADDR,
    chainId: CHAINS.BASE_SEPOLIA,
    safeTxHash: SAFE_TX_HASH,
    to: '0x036cbd53842c5426634e7929541ec2318f3dcf7e',
    value: 0n,
    data: '0xa9059cbb00000000000000000000000008af3dcb58e47ec8db189cbc564f15cd9e1e9cab0000000000000000000000000000000000000000000000000000000000002710',
    operation: '0',
    safeTxGas: 0n,
    baseGas: 0n,
    gasPrice: 0n,
    gasToken: '0x0000000000000000000000000000000000000000',
    refundReceiver: '0x0000000000000000000000000000000000000000',
    signatures:
      '0x0378f727634c6512f9db7b1d98c25d09696ba46a1fb848e576f4094f3cb46301706487e65ddf47b6997d36990d6cda905ea4cdb1b63d99151ccc2fce7658bc141f'
  },
  spends: [
    {
      token,
      amount: 10000n
    }
  ],
  debits: [
    {
      chainId: CHAINS.CHIADO,
      amount: 4950n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 0,
      safe: SAFE_ADDR
    },
    {
      chainId: CHAINS.OP_SEPOLIA,
      amount: 5050n,
      token,
      feeBeneficiary: zeroAddress,
      feeAmount: 0n,
      index: 1,
      safe: SAFE_ADDR
    }
  ],
  records: [
    {
      kind: RecordKind.PRE,
      recorder: '0x00000000000000000000000000000000000000aa',
      data: '0x1122'
    }
  ]
}

describe('TransactionPersistence', () => {
  let transactionPersistence: TransactionPersistence
  let app: TestingModule

  beforeEach(async () => {
    app = await Test.createTestingModule({
      imports: [TestModules, TypeOrmModule.forFeature([SafenetTransactionEntity])],
      controllers: [],
      providers: [TransactionPersistence]
    }).compile()

    transactionPersistence = app.get<TransactionPersistence>(TransactionPersistence)
  })

  afterEach(async () => {
    // This is needed to close the connection to the database
    await app.close()
  })

  describe('getById', () => {
    it('should throw a TransactionNotFoundException when the transaction does not exist', async () => {
      await expect(transactionPersistence.getById('64191ab7-ec81-3fa5-a514-000000000000')).rejects.toThrow(
        TransactionNotFoundException
      )
    })
  })

  describe('getBySafeTxHash', () => {
    it('should throw a TransactionNotFoundException when the transaction does not exist', async () => {
      await expect(transactionPersistence.getBySafeTxHash(CHAINS.BASE_SEPOLIA, SAFE_TX_HASH)).rejects.toThrow(
        TransactionNotFoundException
      )
    })

    it('should return a transaction', async () => {
      const tx = await transactionPersistence.store(DTO)
      expect(await transactionPersistence.getBySafeTxHash(CHAINS.BASE_SEPOLIA, SAFE_TX_HASH)).toMatchObject(tx)
    })
  })

  describe('getByAttestationHash', () => {
    it('should throw a TransactionNotFoundException when the transaction does not exist', async () => {
      await expect(transactionPersistence.getByAttestationHash(ATTESTATION_HASH)).rejects.toThrow(
        TransactionNotFoundException
      )
    })

    it('should return a transaction', async () => {
      const tx = await transactionPersistence.store(DTO)
      const affected = await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, FULLFILED_AT)
      expect(affected).toBe(1)
      expect(await transactionPersistence.getById(tx.id)).toMatchObject({
        ...tx,
        updatedAt: expect.any(Date),
        status: 'EXECUTED',
        attestationHash: ATTESTATION_HASH,
        fulfilledAt: FULLFILED_AT
      })
    })
  })

  describe('store', () => {
    it('should store a new Safenet transaction', async () => {
      const tx = await transactionPersistence.store(DTO)

      const entityToMatch = {
        id: expect.any(String),
        createdAt: expect.any(Date),
        updatedAt: expect.any(Date),
        chainId: DTO.chainId,
        safe: DTO.safeTx.safe,
        liquidityProvider: DTO.liquidityProvider,
        status: 'SUBMITTED',
        safeTx: {
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          ...DTO.safeTx
        },
        spends: DTO.spends.map((spend) => ({
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          ...spend
        })),
        debits: DTO.debits.map((debit) => ({
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          status: 'PENDING',
          ...debit
        })),
        records: DTO.records.map((record) => ({
          id: expect.any(String),
          createdAt: expect.any(Date),
          updatedAt: expect.any(Date),
          ...record
        }))
      }

      expect(await transactionPersistence.getById(tx.id)).toMatchObject(entityToMatch)
      expect(await transactionPersistence.getBySafeTxHash(DTO.chainId, DTO.safeTx.safeTxHash)).toMatchObject(
        entityToMatch
      )
    })
  })

  describe('markAsExecuted', () => {
    it('should mark a transaction as executed', async () => {
      const tx = await transactionPersistence.store(DTO)
      const affected = await transactionPersistence.markAsExecuted(tx.id, ATTESTATION_HASH, FULLFILED_AT)
      expect(affected).toBe(1)
      expect(await transactionPersistence.getById(tx.id)).toMatchObject({
        ...tx,
        updatedAt: expect.any(Date),
        status: 'EXECUTED',
        attestationHash: ATTESTATION_HASH,
        fulfilledAt: FULLFILED_AT
      })
    })
  })
})
