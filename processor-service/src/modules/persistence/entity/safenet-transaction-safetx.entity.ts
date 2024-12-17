import { bigintTransformer } from '@safe-global/safenet-nestjs-shared'
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Address, Hash, Hex } from 'viem'

import { SafenetTransactionEntity } from './safenet-transaction.entity'

@Entity('safenet_transaction_safetx')
export class SafenetTransactionSafeTxEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @OneToOne(() => SafenetTransactionEntity, (t) => t.safeTx)
  @JoinColumn([{ name: 'txId', referencedColumnName: 'id' }])
  transaction!: SafenetTransactionEntity

  @Column()
  safe!: Address
  @Column()
  chainId!: number
  @Column()
  safeTxHash!: Hash
  @Column()
  to!: Address
  @Column({ type: 'bigint', transformer: bigintTransformer })
  value!: bigint
  @Column()
  data!: Hex
  @Column()
  operation!: string
  @Column({ type: 'bigint', transformer: bigintTransformer })
  safeTxGas!: bigint
  @Column({ type: 'bigint', transformer: bigintTransformer })
  baseGas!: bigint
  @Column({ type: 'bigint', transformer: bigintTransformer })
  gasPrice!: bigint
  @Column()
  gasToken!: Address
  @Column()
  refundReceiver!: Address
  @Column()
  signatures!: Hex
}
