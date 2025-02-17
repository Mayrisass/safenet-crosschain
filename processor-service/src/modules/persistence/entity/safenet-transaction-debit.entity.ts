import { bigintTransformer } from '@safe-global/safenet-nestjs-shared'
import { Token } from 'src/libs/types'
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Address, Hash } from 'viem'

import { SafenetTransactionChallengeEntity } from './safenet-transaction-challenge.entity'
import { SafenetTransactionEntity } from './safenet-transaction.entity'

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

  @OneToOne(() => SafenetTransactionChallengeEntity, (c) => c.debit, {
    cascade: ['insert', 'update', 'remove']
  })
  challenge?: SafenetTransactionChallengeEntity

  @Column()
  chainId!: number
  @Column()
  safe!: Address
  @Column()
  token!: Token
  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount!: bigint
  @Column()
  feeBeneficiary!: Address
  @Column({ type: 'bigint', transformer: bigintTransformer })
  feeAmount!: bigint
  @Column()
  index!: number
  @Column({ nullable: true })
  settlementHash?: Hash
  @Column({ default: 'PENDING' })
  status!: 'PENDING' | 'READY' | 'INITIATED' | 'CHALLENGED' | 'PROVEN' | 'EXECUTED' | 'FAILED'
  @Column({ nullable: true })
  initTxHash?: Hash
  @Column({ nullable: true })
  initAt?: Date
  @Column({ nullable: true })
  executionTxHash?: Hash
  @Column({ nullable: true })
  executedAt?: Date
}
