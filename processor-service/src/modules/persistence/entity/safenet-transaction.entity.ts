import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn
} from 'typeorm'
import { Address, Hash } from 'viem'

import { SafenetTransactionDebitEntity } from './safenet-transaction-debit.entity'
import { SafenetTransactionRecordEntity } from './safenet-transaction-record.entity'
import { SafenetTransactionSafeTxEntity } from './safenet-transaction-safetx.entity'
import { SafenetTransactionSpendEntity } from './safenet-transaction-spend.entity'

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
  @Column({ default: 'SUBMITTED' })
  status!: 'SUBMITTED' | 'EXECUTED' | 'FAILED'
  @Column({ nullable: true })
  fulfillmentTxHash?: Hash
  @Column({ nullable: true })
  fulfilledAt?: Date
  @Column({ nullable: true })
  attestationHash?: Hash

  @OneToOne(() => SafenetTransactionSafeTxEntity, (s) => s.transaction, {
    cascade: ['insert', 'update', 'remove']
  })
  safeTx!: SafenetTransactionSafeTxEntity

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
