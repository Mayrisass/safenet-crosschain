import { Column, CreateDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm'
import { Address, Hash, Hex } from 'viem'
import { bigintTransformer } from '../../../libs/db/db.utils'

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
  srcChainId!: number
  @Column()
  destChainId!: number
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
  fundsReqToken!: Address
  @Column({ type: 'bigint', transformer: bigintTransformer })
  fundsReqAmount!: bigint
  @Column()
  processor!: Address
  @Column()
  executionHash?: Hash
  @Column({ nullable: true })
  settlementHash?: Hash
  @Column()
  status!: 'PROCESSING' | 'SETTLED'
}
