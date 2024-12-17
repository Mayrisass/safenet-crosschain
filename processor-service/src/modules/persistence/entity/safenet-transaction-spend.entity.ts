import { bigintTransformer } from '@safe-global/safenet-nestjs-shared'
import { Token } from 'src/libs/types'
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'

import { SafenetTransactionEntity } from './safenet-transaction.entity'

@Entity('safenet_transaction_spend')
export class SafenetTransactionSpendEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @ManyToOne(() => SafenetTransactionEntity, (t) => t.spends)
  @JoinColumn([{ name: 'txId', referencedColumnName: 'id' }])
  transaction!: SafenetTransactionEntity

  @Column()
  token!: Token
  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount!: bigint
}
