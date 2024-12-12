import { bigintTransformer } from '@safe-global/safenet-nestjs-shared'
import { Token } from 'src/libs/types'
import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Address, Hash, Hex } from 'viem'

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
  @Column()
  fundsReqToken!: Token
  @Column({ type: 'bigint', transformer: bigintTransformer })
  fundsReqAmount!: bigint
  @Column()
  processor!: Address
  @Column()
  executionHash?: Hash

  @OneToMany(() => SafenetTransactionFundsSettlementEntity, (s) => s.transaction, {
    cascade: ['insert', 'update', 'remove'],
    nullable: true
  })
  fundsSettlements?: SafenetTransactionFundsSettlementEntity[]
}

@Entity('safenet_transaction_funds_settlement')
export class SafenetTransactionFundsSettlementEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string
  @CreateDateColumn()
  createdAt!: Date
  @UpdateDateColumn()
  updatedAt!: Date

  @ManyToOne(() => SafenetTransactionEntity, (t) => t.fundsSettlements, { nullable: false })
  @JoinColumn([{ name: 'transaction', referencedColumnName: 'id' }])
  @Index()
  transaction!: SafenetTransactionEntity
  @Column()
  token!: Token
  @Column()
  chainId!: number
  @Column({ type: 'bigint', transformer: bigintTransformer })
  amount!: bigint
  @Column({ nullable: true })
  settlementHash?: Hash
  @Column({ default: 'PROCESSING' })
  status!: 'PROCESSING' | 'SETTLED'
}
