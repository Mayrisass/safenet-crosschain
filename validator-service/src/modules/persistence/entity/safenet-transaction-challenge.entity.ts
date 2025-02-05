import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'
import { Address, Hash } from 'viem'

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
