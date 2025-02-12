import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Hash, Address } from 'viem'

import { SafenetTransactionDebitEntity } from './safenet-transaction-debit.entity'

export enum ChallengeStatus {
  PENDING = 'PENDING',
  VALID = 'VALID',
  INVALID = 'INVALID'
}

@Entity('safenet_transaction_challenge')
export class SafenetTransactionChallengeEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @OneToOne(() => SafenetTransactionDebitEntity, (d) => d.challenge)
  @JoinColumn([{ name: 'debitId', referencedColumnName: 'id' }])
  debit!: SafenetTransactionDebitEntity

  @Column()
  settlementHash!: Hash
  @Column()
  chainId!: number
  @Column()
  status!: ChallengeStatus
  @Column()
  challengedBy!: Address
  @Column()
  challengedTxHash!: Hash
  @Column()
  challengedAt!: Date
}
