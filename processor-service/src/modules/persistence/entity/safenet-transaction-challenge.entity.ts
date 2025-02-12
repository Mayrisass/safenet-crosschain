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
  PENDING = 'PENDING', // The challenge was triggered, the attestation is ready to be bridged to the homechain (if valid)
  WAITING = 'WAITING', // The attestation is bridged to the homechain and the challenge is waiting for the validity proof
  VALID = 'VALID', // The validity proof has been bridged to the debitchain and the settlement is ready to be executed
  INVALID = 'INVALID' // The challenge has been finalized by the validator after the proof_period has expired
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
