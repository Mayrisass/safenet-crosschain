import { RecordKind } from '@safe-global/safenet-nestjs-shared'
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Address, Hex } from 'viem'

import { SafenetTransactionEntity } from './safenet-transaction.entity'

@Entity('safenet_transaction_record')
export class SafenetTransactionRecordEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @ManyToOne(() => SafenetTransactionEntity, (t) => t.records)
  @JoinColumn([{ name: 'txId', referencedColumnName: 'id' }])
  transaction!: SafenetTransactionEntity

  @Column()
  recorder!: Address
  @Column()
  data!: Hex
  @Column()
  kind!: RecordKind
}
