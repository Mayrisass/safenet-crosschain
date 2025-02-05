import { bigintTransformer } from '@safe-global/safenet-nestjs-shared'
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Address, Hash } from 'viem'

import { SafenetTransactionEntity } from './safenet-transaction.entity'

export enum DebitStatus {
  READY = 'READY',
  INITIATED = 'INITIATED',
  CHALLENGED = 'CHALLENGED',
  PROVEN = 'PROVEN',
  EXECUTED = 'EXECUTED',
  INVALID = 'INVALID'
}

@Entity('safenet_transaction_debit')
export class SafenetTransactionDebitEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @ManyToOne(() => SafenetTransactionEntity, (t) => t.debits)
  @JoinColumn([{ name: 'txId', referencedColumnName: 'id' }])
  transaction!: SafenetTransactionEntity

  @Column()
  safe!: Address
  @Column()
  chainId!: number
  @Column()
  token!: string
  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount!: bigint
  @Column()
  feeBeneficiary!: Address
  @Column({ type: 'bigint', transformer: bigintTransformer })
  feeAmount!: bigint
  @Column()
  index!: number
  @Column()
  settlementHash!: Hash
  @Column()
  status!: DebitStatus
  @Column()
  initTxHash?: Hash
  @Column()
  initAt?: Date
  @Column()
  challengedTxHash?: Hash
  @Column()
  challengedAt?: Date
  @Column({ nullable: true })
  executionTxHash?: Hash
  @Column({ nullable: true })
  executedAt?: Date
}
