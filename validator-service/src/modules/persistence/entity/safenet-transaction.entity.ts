import { Column, CreateDateColumn, Entity, OneToMany, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'
import { Address, Hash } from 'viem'

import { SafenetTransactionDebitEntity } from './safenet-transaction-debit.entity'
import { SafenetTransactionRecordEntity } from './safenet-transaction-record.entity'
import { SafenetTransactionSpendEntity } from './safenet-transaction-spend.entity'

export enum TransactionStatus {
  EXECUTED = 'EXECUTED',
  FAILED = 'FAILED'
}

@Entity('safenet_transaction')
export class SafenetTransactionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @Column()
  safe!: Address
  @Column()
  chainId!: number
  @Column()
  liquidityProvider!: Address
  @Column()
  status!: TransactionStatus
  @Column()
  fulfillmentTxHash!: Hash
  @Column()
  fulfilledAt!: Date
  @Column()
  attestationHash!: Hash

  @OneToMany(() => SafenetTransactionSpendEntity, (s) => s.transaction, {
    cascade: ['insert', 'update', 'remove']
  })
  spends?: SafenetTransactionSpendEntity[]

  @OneToMany(() => SafenetTransactionDebitEntity, (d) => d.transaction, {
    cascade: ['insert', 'update', 'remove']
  })
  debits?: SafenetTransactionDebitEntity[]

  @OneToMany(() => SafenetTransactionRecordEntity, (r) => r.transaction, {
    cascade: ['insert', 'update', 'remove']
  })
  records?: SafenetTransactionRecordEntity[]
}
